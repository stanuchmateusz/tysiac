//! Realtime API. Clients call methods over one WebSocket and get events back.
//!
//! ```text
//! server  {"c": "<connection id>"}                 first message
//! client  {"i": 5, "m": "PlayCard", "a": ["ROOM", "AS"]}
//! server  {"i": 5, "r": <result>}  or  {"i": 5, "x": "<error>"}
//! server  {"e": "UpdateContext", "a": [<payload>]}
//! ```
//!
//! Locks are held only for in-memory work, never across an await. A task that needs several takes them
//! in this order: one table's game, `lobbies`, `tables`, `links`.

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use axum::extract::ws::Utf8Bytes;
use parking_lot::{Mutex, MutexGuard, RwLock};
use serde::{Deserialize, Serialize};
use serde_json::value::{RawValue, to_raw_value};
use tokio::sync::{Notify, mpsc};
use uuid::Uuid;

use crate::action::Action;
use crate::bot::{self, Policy};
use crate::card::{Card, GameMode};
use crate::contexts::{GameSummary, UserContext};
use crate::db::Db;
use crate::game::{Game, Phase, Player, RuleError, Seat, new_rng};
use crate::lobby::{Lobby, LobbySummary, SettingsView, check_password, room_code};
use crate::nickname;
use crate::persist::TableStore;
use crate::replay::ReplayReader;
use crate::telemetry::TrajectoryLogger;

/// Messages a client may lag behind before it is disconnected.
const SEND_QUEUE: usize = 256;

type Reply = Result<Option<Box<RawValue>>, RuleError>;

fn err<T>(text: &'static str) -> Result<T, RuleError> {
    Err(RuleError::new(text))
}

/// Who is on the other end of a socket.
#[derive(Clone, Debug, Default)]
pub struct Connection {
    pub id: String,
    pub account: Option<Uuid>,
    /// Id a guest's browser made up for itself. Lets them return to their seat.
    pub guest_id: Option<String>,
}

impl Connection {
    fn user_id(&self) -> Option<String> {
        self.account.map(|id| id.to_string()).or_else(|| self.guest_id.clone())
    }
}

struct Link {
    sender: mpsc::Sender<Utf8Bytes>,
    closed: Arc<Notify>,
}

/// The socket's end of a [`Link`].
pub struct Inbox {
    pub messages: mpsc::Receiver<Utf8Bytes>,
    pub closed: Arc<Notify>,
}

const IDLE_LIMIT: Duration = Duration::from_secs(24 * 60 * 60);

fn time_left(game: &Game) -> Duration {
    IDLE_LIMIT.saturating_sub(game.last_activity.elapsed().unwrap_or_default())
}

pub struct Table {
    game: Mutex<Game>,
    /// Tells the table's task that something changed.
    changed: Notify,
    removed: AtomicBool,
}

#[derive(Clone, Copy)]
pub struct Pace {
    pub before_bot: Duration,
    pub after_trick: Duration,
}

impl Default for Pace {
    fn default() -> Self {
        Pace { before_bot: Duration::from_millis(1200), after_trick: Duration::from_millis(2000) }
    }
}

/// What the hub works with. Tests leave most of it out.
#[derive(Default)]
pub struct Services {
    pub db: Option<Db>,
    pub store: Option<TableStore>,
    pub logger: Option<Arc<TrajectoryLogger>>,
    pub replays: Option<Arc<ReplayReader>>,
    pub policy: Option<Policy>,
    pub admin_token: Option<String>,
    pub pace: Pace,
}

pub struct Hub {
    services: Services,
    links: RwLock<HashMap<String, Link>>,
    lobbies: Mutex<HashMap<String, Lobby>>,
    tables: RwLock<HashMap<String, Arc<Table>>>,
}

#[derive(Serialize)]
struct EventMessage<'a, T> {
    e: &'a str,
    a: T,
}

/// `args` is a tuple or an array: the event's arguments.
fn event<T: Serialize>(name: &str, args: T) -> Utf8Bytes {
    serde_json::to_string(&EventMessage { e: name, a: args }).expect("events are plain data").into()
}

const NO_ARGS: [(); 0] = [];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Update<'a> {
    game_ctx: &'a RawValue,
    user_ctx: UserContext<'a>,
}

#[derive(Deserialize)]
struct Request<'a> {
    i: u64,
    #[serde(borrow)]
    m: std::borrow::Cow<'a, str>,
    #[serde(borrow, default)]
    a: Vec<&'a RawValue>,
}

#[derive(Serialize)]
struct Response<'a> {
    i: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    r: Option<&'a RawValue>,
    #[serde(skip_serializing_if = "Option::is_none")]
    x: Option<String>,
}

struct Args<'a>(Vec<&'a RawValue>);

impl<'a> Args<'a> {
    fn get<T: Deserialize<'a>>(&self, index: usize) -> Result<T, RuleError> {
        let raw = self.0.get(index).map_or("null", |raw| raw.get());
        serde_json::from_str(raw).map_err(|_| RuleError::new("Invalid arguments"))
    }
}

fn reply<T: Serialize>(value: T) -> Reply {
    to_raw_value(&value).map(Some).map_err(|_| RuleError::new("Cannot send the result"))
}

fn lobby_in<'a>(lobbies: &'a mut HashMap<String, Lobby>, code: &str) -> Result<&'a mut Lobby, RuleError> {
    lobbies.get_mut(code).ok_or(RuleError::new("Room not found"))
}

fn not_in_room(code: &str) -> RuleError {
    RuleError::new(format!("Player not found in room {code}"))
}

impl Hub {
    pub fn new(services: Services) -> Arc<Hub> {
        let hub = Arc::new(Hub {
            services,
            links: Default::default(),
            lobbies: Default::default(),
            tables: Default::default(),
        });
        hub.restore_tables();
        let weak = Arc::downgrade(&hub);
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(30)).await;
                let Some(hub) = weak.upgrade() else { break };
                hub.lobbies.lock().retain(|code, lobby| {
                    if lobby.updated.elapsed() < IDLE_LIMIT {
                        return true;
                    }
                    for p in lobby.players().iter().filter(|p| !p.is_bot) {
                        hub.send(&p.connection_id, event("RoomClosed", (code, "lobby")));
                    }
                    false
                });
            }
        });
        hub
    }

    fn restore_tables(self: &Arc<Self>) {
        let Some(store) = &self.services.store else { return };
        for saved in store.load_all() {
            let code = saved.room_code.clone();
            match saved.restore(self.services.logger.clone()) {
                Ok(game) if self.table(&code).is_err() => {
                    tracing::info!(room = code, phase = game.phase().name(), "Restored a table");
                    self.record_if_finished(&game);
                    if time_left(&game).is_zero() {
                        store.delete(&code);
                        continue;
                    }
                    self.open_table(game);
                }
                Ok(_) => tracing::warn!(room = code, "Skipping a saved table: its code is taken"),
                Err(error) => tracing::warn!(room = code, %error, "Failed to restore a table"),
            }
        }
    }

    // --- connections ---

    pub fn connect(&self, conn: &Connection) -> Inbox {
        let (sender, messages) = mpsc::channel(SEND_QUEUE);
        let closed = Arc::new(Notify::new());
        #[derive(Serialize)]
        struct Hello<'a> {
            c: &'a str,
        }
        let hello = serde_json::to_string(&Hello { c: &conn.id }).expect("plain data");
        let _ = sender.try_send(hello.into());
        self.links.write().insert(conn.id.clone(), Link { sender, closed: closed.clone() });

        if let Some(user) = conn.user_id() {
            self.return_to_table(conn, &user);
        }
        Inbox { messages, closed }
    }

    /// Puts a returning player back in their seat.
    fn return_to_table(&self, conn: &Connection, user_id: &str) {
        let tables: Vec<Arc<Table>> = self.tables.read().values().cloned().collect();
        let mut finished = None;
        for table in tables {
            let mut game = table.game.lock();
            let Some(seat) = game.seat_by_user(user_id) else { continue };
            if game.phase() == Phase::GameOver {
                drop(game);
                finished = Some(table);
                continue;
            }
            self.reseat(&table, &mut game, seat, conn);
            return;
        }
        if let Some(table) = finished {
            let mut game = table.game.lock();
            if let Some(seat) = game.seat_by_user(user_id) {
                self.reseat(&table, &mut game, seat, conn);
            }
        }
    }

    fn reseat(&self, table: &Table, game: &mut Game, seat: Seat, conn: &Connection) {
        if table.removed.load(Ordering::Relaxed) {
            return;
        }
        tracing::info!(room = game.code, "Player is back at the table");
        game.reconnect(seat, &conn.id);
        self.send(&conn.id, event("ReconnectState", (&game.code,)));
        self.push_state(game);
        table.changed.notify_one();
    }

    pub fn disconnect(self: &Arc<Self>, conn: &Connection) {
        self.links.write().remove(&conn.id);
        {
            let mut lobbies = self.lobbies.lock();
            let codes: Vec<String> = lobbies
                .iter()
                .filter(|(_, lobby)| lobby.by_connection(&conn.id).is_some())
                .map(|(code, _)| code.clone())
                .collect();
            for code in codes {
                self.leave_lobby(&mut lobbies, &code, &conn.id);
            }
        }
        let tables: Vec<Arc<Table>> = self.tables.read().values().cloned().collect();
        for table in tables {
            let mut game = table.game.lock();
            if table.removed.load(Ordering::Relaxed) {
                continue;
            }
            game.admin_spectators.retain(|id| *id != conn.id);
            game.public_spectators.retain(|id| *id != conn.id);
            let Some(seat) = game.seat_by_connection(&conn.id) else { continue };
            game.pause(seat);
            if game.phase() == Phase::GameOver && self.after_vote(&mut game, None) {
                continue;
            }
            self.push_state(&game);
        }
    }

    fn send(&self, connection_id: &str, message: Utf8Bytes) {
        let full = match self.links.read().get(connection_id) {
            Some(link) => link.sender.try_send(message).is_err(),
            None => false,
        };
        if full && let Some(link) = self.links.write().remove(connection_id) {
            tracing::warn!(connection_id, "Dropping a client that cannot keep up");
            link.closed.notify_one();
        }
    }

    // --- requests ---

    /// Handles one message. The answer goes out after the events the request caused.
    pub async fn handle(self: &Arc<Self>, conn: &Connection, text: &str) {
        let Ok(request) = serde_json::from_str::<Request>(text) else { return };
        let result = self.invoke(conn, &request.m, Args(request.a)).await;
        let response = match &result {
            Ok(value) => Response { i: request.i, r: value.as_deref(), x: None },
            Err(error) => {
                tracing::debug!(method = &*request.m, %error, "Request refused");
                Response { i: request.i, r: None, x: Some(error.to_string()) }
            }
        };
        self.send(&conn.id, serde_json::to_string(&response).expect("plain data").into());
    }

    async fn invoke(self: &Arc<Self>, conn: &Connection, method: &str, args: Args<'_>) -> Reply {
        let code = || args.get::<String>(0);
        match method {
            "CreateRoom" => {
                let (nick, public) = (args.get(0)?, args.get::<Option<bool>>(1)?.unwrap_or(true));
                let (avatar, password): (Option<String>, Option<String>) = (args.get(2)?, args.get(3)?);
                check_password(password.as_deref())?;
                let player = self.human(conn, nick, avatar).await?;
                self.create_room(conn, player, public, password)?;
            }
            "JoinRoom" => {
                let (code, nick) = (code()?, args.get(1)?);
                let (avatar, password): (Option<String>, Option<String>) = (args.get(2)?, args.get(3)?);
                let player = self.human(conn, nick, avatar).await?;
                self.join_room(conn, &code, player, password.as_deref())?;
            }
            "GetPublicLobbies" => return reply(self.public_lobbies()),
            "GetLobbyContext" => {
                let (code, mut lobbies) = (code()?, self.lobbies.lock());
                let lobby = lobby_in(&mut lobbies, &code)?;
                lobby.by_connection(&conn.id).ok_or(RuleError::new("Player not found"))?;
                self.send(&conn.id, event("LobbyUpdate", (lobby.context(),)));
            }
            "JoinTeam" | "LeaveTeam" => {
                let (code, mut lobbies) = (code()?, self.lobbies.lock());
                let lobby = lobby_in(&mut lobbies, &code)?;
                let player = lobby.by_connection(&conn.id).ok_or_else(|| not_in_room(&code))?.id.clone();
                match method {
                    "JoinTeam" => lobby.join_team(&player, if args.get(1)? { 0 } else { 1 }),
                    _ => lobby.leave_team(&player),
                }
                self.tell_lobby(lobby);
            }
            "LeaveRoom" => {
                self.leave_lobby(&mut self.lobbies.lock(), &code()?, &conn.id);
            }
            "SetLobbyPublic" => {
                let public = args.get(1)?;
                self.as_host(conn, &code()?, "Only host can change lobby visibility", |lobby| {
                    lobby.is_public = public;
                    Ok(())
                })?;
            }
            "SetLobbyPassword" => {
                let password: Option<String> = args.get(1)?;
                self.as_host(conn, &code()?, "Only host can change room password", |lobby| {
                    lobby.set_password(password.as_deref())
                })?;
            }
            "GetLobbyPassword" => {
                let (code, mut lobbies) = (code()?, self.lobbies.lock());
                let lobby = lobby_in(&mut lobbies, &code)?;
                if !lobby.is_host(&conn.id) {
                    return err("Only host can view room password");
                }
                return reply(&lobby.password);
            }
            "AddBots" => self.as_host(conn, &code()?, "Only host can add bots!", |lobby| {
                lobby.add_bots(&mut new_rng());
                Ok(())
            })?,
            "KickPlayer" => {
                let (code, target): (String, String) = (code()?, args.get(1)?);
                self.as_host(conn, &code, "Only host can kick players", |lobby| {
                    lobby.kick(&target).ok_or_else(|| not_in_room(&code))?;
                    self.send(&target, event("Kicked", NO_ARGS));
                    Ok(())
                })?;
            }
            "UpdateRoomSettings" => {
                let settings = args.get::<SettingsView>(1)?.try_into()?;
                self.as_host(conn, &code()?, "Only host can update game settings", |lobby| {
                    lobby.update_settings(settings);
                    Ok(())
                })?;
            }
            "ShuffleTeams" | "ShuffleLobby" => {
                self.as_host(conn, &code()?, "Only host can shuffle teams", |lobby| {
                    lobby.shuffle(&mut new_rng());
                    Ok(())
                })?;
            }
            "StartRoom" => self.start_room(conn, &code()?)?,

            "PlaceBid" => {
                let bid = args.get(1)?;
                self.act(conn, &code()?, |_, _| Ok(Action::Bid(bid)))?;
            }
            "PassBid" => self.act(conn, &code()?, |_, _| Ok(Action::Pass))?,
            "GiveCard" => {
                let (card, to): (String, String) = (args.get(1)?, args.get(2)?);
                self.act(conn, &code()?, |game, _| {
                    // Players who are away have no connection, so their id works too.
                    let target = game.seat_by_connection(&to).or_else(|| game.seat_by_user(&to));
                    let target = target.ok_or(RuleError::new("Target player not found in room"))?;
                    let card = Card::parse(&card).ok_or(RuleError::new(format!("You don't have a card {card}")))?;
                    Ok(Action::Give(card, target))
                })?;
            }
            "PlayCard" => {
                let card: String = args.get(1)?;
                self.act(conn, &code()?, |game, seat| {
                    Card::parse(&card)
                        .filter(|card| game.core.hands[seat as usize].contains(card))
                        .map(Action::Play)
                        .ok_or(RuleError::new("Card not found in player's hand"))
                })?;
            }
            "GetGameContext" => {
                let table = self.table(&code()?)?;
                let mut game = table.game.lock();
                let seat = self.actor(&table, &mut game, conn)?;
                let ctx = to_raw_value(&game.context()).expect("plain data");
                self.send(&conn.id, update(&game, seat, &ctx));
                if game.phase() == Phase::GameOver {
                    self.send(&conn.id, event("RematchVoteUpdate", (game.rematch_state(),)));
                }
            }
            "LeaveGame" => self.leave_game(conn, &code()?)?,
            "Rematch" => self.vote(conn, &code()?, Some(true))?,
            "VoteRematch" => self.vote(conn, &code()?, Some(args.get::<Option<bool>>(1)?.unwrap_or(true)))?,
            "CancelRematchVote" => self.vote(conn, &code()?, None)?,
            "GetRematchVote" => return reply(self.table(&code()?)?.game.lock().rematch_state()),

            "WatchGame" => {
                let table = self.table(&code()?)?;
                let mut game = table.game.lock();
                if table.removed.load(Ordering::Relaxed) {
                    return err("Game not found");
                }
                if !game.is_public {
                    return err("Ten stół nie jest publiczny");
                }
                if !game.public_spectators.contains(&conn.id) {
                    game.public_spectators.push(conn.id.clone());
                }
                self.send(&conn.id, event("PublicSpectatorUpdate", (game.spectator_context(false),)));
            }
            "StopWatching" => {
                if let Ok(table) = self.table(&code()?) {
                    table.game.lock().public_spectators.retain(|id| *id != conn.id);
                }
            }
            "GetFinishedReplay" => {
                let replay = self.replay(code()?).await?.ok_or(RuleError::new("Brak zapisu tej partii"))?;
                if !replay.finished {
                    return err("Ta partia nie została dokończona");
                }
                return Ok(Some(replay.json));
            }

            "AdminValidateToken" => return reply(self.is_admin(args.get(0)?)),
            _ if method.starts_with("Admin") => {
                if !self.is_admin(args.get(0)?) {
                    return err("Unauthorized");
                }
                return self.admin(conn, method, args).await;
            }
            _ => return Err(RuleError::new(format!("Unknown method {method}"))),
        }
        Ok(None)
    }

    fn is_admin(&self, token: Option<String>) -> bool {
        match (&self.services.admin_token, token) {
            // Looks at every byte, so timing does not tell how much of a guess was right.
            (Some(expected), Some(given)) if expected.len() == given.len() => {
                expected.bytes().zip(given.bytes()).fold(0, |diff, (a, b)| diff | (a ^ b)) == 0
            }
            _ => false,
        }
    }

    async fn admin(&self, conn: &Connection, method: &str, args: Args<'_>) -> Reply {
        match method {
            "AdminGetAllLobbies" => return reply(self.lobby_summaries(|_| true, true)),
            "AdminGetAllGames" => {
                let tables: Vec<Arc<Table>> = self.tables.read().values().cloned().collect();
                return reply(tables.iter().map(|t| t.game.lock().summary()).collect::<Vec<GameSummary>>());
            }
            "AdminGetLobbyDetail" => {
                return reply(lobby_in(&mut self.lobbies.lock(), &args.get::<String>(1)?)?.context());
            }
            "AdminCloseGame" => {
                let table = self.table(&args.get::<String>(1)?)?;
                let game = table.game.lock();
                if table.removed.load(Ordering::Relaxed) || game.game_id != args.get::<String>(2)? {
                    return err("Game not found");
                }
                tracing::info!(room = game.code, "Administrator closed the table");
                self.end_table(&game, "admin");
            }
            "AdminSpectateGame" => {
                let table = self.table(&args.get::<String>(1)?)?;
                let mut game = table.game.lock();
                if table.removed.load(Ordering::Relaxed) {
                    return err("Game not found");
                }
                if !game.admin_spectators.contains(&conn.id) {
                    game.admin_spectators.push(conn.id.clone());
                }
                self.send(&conn.id, event("AdminHistory", (&game.code, &game.history)));
                self.send(&conn.id, event("AdminSpectatorUpdate", (game.spectator_context(true),)));
            }
            "AdminStopSpectating" => {
                if let Ok(table) = self.table(&args.get::<String>(1)?) {
                    table.game.lock().admin_spectators.retain(|id| *id != conn.id);
                }
            }
            "AdminListGameLogs" => {
                let Some(replays) = self.services.replays.clone() else { return err("Replay not found") };
                let list = tokio::task::spawn_blocking(move || replays.list()).await;
                return reply(list.map_err(|_| RuleError::new("Cannot read the logs"))?);
            }
            "AdminGetGameReplay" => {
                let replay = self.replay(args.get(1)?).await?.ok_or(RuleError::new("Replay not found"))?;
                return Ok(Some(replay.json));
            }
            _ => return Err(RuleError::new(format!("Unknown method {method}"))),
        }
        Ok(None)
    }

    async fn replay(&self, game_id: String) -> Result<Option<crate::replay::Replay>, RuleError> {
        let Some(replays) = self.services.replays.clone() else { return Ok(None) };
        let read = tokio::task::spawn_blocking(move || replays.replay(&game_id));
        read.await.map_err(|_| RuleError::new("Cannot read the logs"))
    }

    async fn human(&self, conn: &Connection, nick: String, avatar: Option<String>) -> Result<Player, RuleError> {
        if !nickname::is_valid(&nick) {
            return err("Invalid nickname");
        }
        let mut player = Player::human(&*conn.id, nick, conn.user_id());
        player.avatar = nickname::clean_avatar(avatar.as_deref());
        if let (Some(db), Some(account)) = (&self.services.db, conn.account) {
            match db.rename_for_play(account, &player.nickname).await {
                Ok(saved) => player.avatar = player.avatar.or(nickname::clean_avatar(saved.as_deref())),
                Err(error) => tracing::warn!(%error, "Failed to read the player's account"),
            }
        }
        Ok(player)
    }

    // --- lobbies ---

    fn tell_lobby(&self, lobby: &mut Lobby) {
        lobby.updated = tokio::time::Instant::now();
        let message = event("LobbyUpdate", (lobby.context(),));
        for player in lobby.players().iter().filter(|p| !p.is_bot) {
            self.send(&player.connection_id, message.clone());
        }
    }

    fn as_host(
        &self,
        conn: &Connection,
        code: &str,
        refusal: &'static str,
        change: impl FnOnce(&mut Lobby) -> Result<(), RuleError>,
    ) -> Result<(), RuleError> {
        let mut lobbies = self.lobbies.lock();
        let lobby = lobby_in(&mut lobbies, code)?;
        if !lobby.is_host(&conn.id) {
            return err(refusal);
        }
        change(lobby)?;
        self.tell_lobby(lobby);
        Ok(())
    }

    fn free_code(&self, lobbies: &HashMap<String, Lobby>) -> String {
        let mut rng = new_rng();
        loop {
            let code = room_code(&mut rng);
            if !lobbies.contains_key(&code) && !self.tables.read().contains_key(&code) {
                return code;
            }
        }
    }

    fn create_room(
        &self,
        conn: &Connection,
        player: Player,
        public: bool,
        password: Option<String>,
    ) -> Result<(), RuleError> {
        let mut lobbies = self.lobbies.lock();
        let mut lobby = Lobby::new(self.free_code(&lobbies), player);
        lobby.is_public = public;
        lobby.set_password(password.as_deref())?;
        tracing::info!(room = lobby.code, public, "Created a room");
        self.send(&conn.id, event("RoomCreated", (&lobby.code,)));
        lobbies.insert(lobby.code.clone(), lobby);
        Ok(())
    }

    fn join_room(
        &self,
        conn: &Connection,
        code: &str,
        player: Player,
        password: Option<&str>,
    ) -> Result<(), RuleError> {
        let mut lobbies = self.lobbies.lock();
        let lobby = lobby_in(&mut lobbies, code)?;
        lobby.check_entry(password)?;
        if !lobby.add(player) {
            return err("Room is full");
        }
        self.send(&conn.id, event("RoomJoined", (code,)));
        self.tell_lobby(lobby);
        Ok(())
    }

    pub fn lobby_exists(&self, code: &str) -> bool {
        self.lobbies.lock().contains_key(code)
    }

    fn lobby_summaries(&self, wanted: impl Fn(&Lobby) -> bool, for_admin: bool) -> Vec<LobbySummary> {
        let lobbies = self.lobbies.lock();
        let mut list: Vec<LobbySummary> =
            lobbies.values().filter(|l| wanted(l)).map(|l| l.summary(for_admin)).collect();
        list.sort_by_key(|l| std::cmp::Reverse(l.player_count));
        list
    }

    pub fn public_lobbies(&self) -> Vec<LobbySummary> {
        self.lobby_summaries(|l| l.is_public && !l.is_full(), false)
    }

    fn leave_lobby(&self, lobbies: &mut MutexGuard<HashMap<String, Lobby>>, code: &str, connection_id: &str) {
        let Some(lobby) = lobbies.get_mut(code) else { return };
        if lobby.remove(connection_id).is_none() {
            return;
        }
        if lobby.has_humans() {
            self.tell_lobby(lobby);
        } else {
            tracing::info!(room = code, "Everyone left, room closed");
            lobbies.remove(code);
        }
    }

    // --- tables ---

    fn table(&self, code: &str) -> Result<Arc<Table>, RuleError> {
        self.tables.read().get(code).cloned().ok_or(RuleError::new("Game not found"))
    }

    fn open_table(self: &Arc<Self>, game: Game) -> Arc<Table> {
        let code = game.code.clone();
        let table = Arc::new(Table { game: Mutex::new(game), changed: Notify::new(), removed: AtomicBool::new(false) });
        self.tables.write().insert(code, table.clone());
        tokio::spawn(self.clone().run_table(table.clone()));
        table
    }

    fn end_table(&self, game: &Game, reason: &str) {
        let message = event("RoomClosed", (&game.code, reason));
        self.tell_table(game, message.clone());
        for id in game.admin_spectators.iter().chain(&game.public_spectators) {
            self.send(id, message.clone());
        }
        self.close_table(&game.code);
    }

    fn close_table(&self, code: &str) {
        if let Some(table) = self.tables.write().remove(code) {
            table.removed.store(true, Ordering::Relaxed);
            table.changed.notify_one();
            if let Some(store) = &self.services.store {
                store.delete(code);
            }
        }
    }

    fn start_room(self: &Arc<Self>, conn: &Connection, code: &str) -> Result<(), RuleError> {
        let mut game = {
            let mut lobbies = self.lobbies.lock();
            let lobby = lobby_in(&mut lobbies, code)?;
            if !lobby.is_host(&conn.id) {
                return err("Only host can start the game");
            }
            if !lobby.is_ready() {
                return err("Not enough players to start the game");
            }
            let logger = self.services.logger.clone();
            let game = Game::new(code.into(), lobby.seated(), lobby.settings, lobby.is_public, logger)?;
            lobbies.remove(code);
            game
        };
        game.start()?;
        tracing::info!(room = code, "Game started");
        self.tell_table(&game, event("GameStarted", NO_ARGS));
        self.push_state(&game);
        self.tell_table(&game, event("GameCreated", NO_ARGS));
        self.open_table(game);
        Ok(())
    }

    /// Plays the bots' turns and clears finished tricks, at a pace people can follow.
    async fn run_table(self: Arc<Self>, table: Arc<Table>) {
        loop {
            let changed = table.changed.notified();
            let (remaining, wait) = {
                let game = table.game.lock();
                if table.removed.load(Ordering::Relaxed) {
                    return;
                }
                let remaining = time_left(&game);
                if remaining.is_zero() {
                    tracing::info!(room = game.code, "Closing inactive table");
                    self.end_table(&game, "expired");
                    return;
                }
                let wait = match game.phase() {
                    // Nobody is watching: hold the game until someone comes back.
                    _ if game.active_humans().is_empty() => None,
                    Phase::ShowTable => Some(self.services.pace.after_trick),
                    phase if phase.awaits_player() && game.core.is_bot(game.core.current()) => {
                        Some(self.services.pace.before_bot)
                    }
                    _ => None,
                };
                (remaining, wait)
            };
            let Some(wait) = wait else {
                let _ = tokio::time::timeout(remaining, changed).await;
                continue;
            };
            tokio::time::sleep(wait.min(remaining)).await;
            if table.removed.load(Ordering::Relaxed) {
                return;
            }
            let stepped = {
                let mut game = table.game.lock();
                if table.removed.load(Ordering::Relaxed) || time_left(&game).is_zero() {
                    continue;
                }
                self.step(&mut game)
            };
            if let Err(error) = stepped {
                tracing::error!(room = table.game.lock().code, %error, "The table is stuck");
                let _ = tokio::time::timeout(remaining, changed).await;
            }
        }
    }

    fn step(&self, game: &mut Game) -> Result<(), RuleError> {
        if game.phase() == Phase::ShowTable {
            let summaries = game.complete_take()?;
            game.last_activity = std::time::SystemTime::now();
            self.push_state(game);
            for (seat, player) in game.players.iter().enumerate() {
                let team = game.core.team_of(seat as Seat);
                if let (false, Some(all)) = (player.is_bot, &summaries) {
                    self.send(&player.connection_id, event("RoundSummary", (&all[team.0 as usize],)));
                }
            }
            self.record_if_finished(game);
            return Ok(());
        }
        let seat = game.core.current();
        let mut options = Vec::new();
        let choice = self.services.policy.as_ref().and_then(|policy| {
            policy.choose_with_scores(&game.core, seat, |action, score| {
                options.push((action.to_string(), Some(score)));
            })
        });
        let action = match choice {
            Some(action) => action,
            None => {
                options = game.core.legal_actions(seat).into_iter().map(|a| (a.to_string(), None)).collect();
                bot::suggest(&game.core, seat, &mut new_rng()).ok_or(RuleError::new("No bot move"))?
            }
        };
        self.apply_move(game, seat, action, options)
    }

    fn record_if_finished(&self, game: &Game) {
        if game.phase() != Phase::GameOver {
            return;
        }
        if let Some(db) = self.services.db.clone() {
            let finished = crate::db::FinishedMatch::of(game);
            tokio::spawn(async move {
                if let Err(error) = db.record_match(&finished).await {
                    tracing::warn!(game = finished.game_id, %error, "Failed to record a finished game");
                }
            });
        }
    }

    fn tell_table(&self, game: &Game, message: Utf8Bytes) {
        for seat in 0..game.players.len() as Seat {
            if game.can_receive(seat) {
                self.send(&game.player(seat).connection_id, message.clone());
            }
        }
    }

    /// Sends everyone at the table, and everyone watching, what they may see. Then saves the table.
    fn push_state(&self, game: &Game) {
        let ctx = to_raw_value(&game.context()).expect("plain data");
        for seat in 0..game.players.len() as Seat {
            if game.can_receive(seat) {
                self.send(&game.player(seat).connection_id, update(game, seat, &ctx));
            }
        }
        for (watching, name, reveal) in [
            (&game.admin_spectators, "AdminSpectatorUpdate", true),
            (&game.public_spectators, "PublicSpectatorUpdate", false),
        ] {
            if !watching.is_empty() {
                let message = event(name, (game.spectator_context(reveal),));
                for id in watching {
                    self.send(id, message.clone());
                }
            }
        }
        if let Some(store) = &self.services.store {
            store.save(game);
        }
    }

    /// The caller's seat. They get it back if their connection changed.
    fn actor(&self, table: &Table, game: &mut Game, conn: &Connection) -> Result<Seat, RuleError> {
        if table.removed.load(Ordering::Relaxed) {
            return err("Game not found");
        }
        let away = game.away().len();
        let seat = game.find_actor(&conn.id, conn.user_id().as_deref()).ok_or_else(|| not_in_room(&game.code))?;
        if game.away().len() != away {
            table.changed.notify_one();
        }
        Ok(seat)
    }

    fn act(
        &self,
        conn: &Connection,
        code: &str,
        choose: impl FnOnce(&Game, Seat) -> Result<Action, RuleError>,
    ) -> Result<(), RuleError> {
        let table = self.table(code)?;
        let mut game = table.game.lock();
        let seat = self.actor(&table, &mut game, conn)?;
        let action = choose(&game, seat)?;
        self.apply_move(&mut game, seat, action, Vec::new())?;
        table.changed.notify_one();
        Ok(())
    }

    fn apply_move(
        &self, game: &mut Game, seat: Seat, action: Action, options: Vec<(String, Option<f32>)>,
    ) -> Result<(), RuleError> {
        let round = game.core.round_idx;
        game.act(seat, action)?;
        game.last_activity = std::time::SystemTime::now();
        let record = crate::game::MoveRecord {
            round, seat, action: action.to_string(), bot: game.core.is_bot(seat), options,
        };
        for id in &game.admin_spectators {
            self.send(id, event("AdminMove", (&game.code, &record)));
        }
        game.history.push(record);
        self.push_state(game);
        Ok(())
    }

    fn leave_game(self: &Arc<Self>, conn: &Connection, code: &str) -> Result<(), RuleError> {
        let Ok(table) = self.table(code) else { return Ok(()) };
        let mut game = table.game.lock();
        let seat = self.actor(&table, &mut game, conn)?;
        let nickname = game.player(seat).nickname.clone();
        game.abandon(seat);
        tracing::info!(room = code, "A player left the game");
        if game.all_humans_left() {
            self.close_table(code);
            return Ok(());
        }
        if game.phase() == Phase::GameOver && self.after_vote(&mut game, None) {
            return Ok(());
        }
        self.tell_table(&game, event("LeaveGame", (nickname,)));
        self.push_state(&game);
        Ok(())
    }

    // --- rematch ---

    /// `accept` is the vote, or None to take it back.
    fn vote(&self, conn: &Connection, code: &str, accept: Option<bool>) -> Result<(), RuleError> {
        let table = self.table(code)?;
        let mut game = table.game.lock();
        if game.phase() != Phase::GameOver {
            return err("Gra jeszcze trwa");
        }
        let seat = self.actor(&table, &mut game, conn)?;
        match accept {
            Some(accept) => game.vote_rematch(seat, accept),
            None => game.clear_vote(seat),
        }
        self.after_vote(&mut game, Some(seat));
        Ok(())
    }

    /// Opens the next room once everybody agreed, else tells the table how the vote stands.
    fn after_vote(&self, game: &mut Game, voter: Option<Seat>) -> bool {
        if !game.try_start_rematch() {
            self.tell_table(game, event("RematchVoteUpdate", (game.rematch_state(),)));
            return false;
        }
        let humans = game.active_humans();
        let host = voter.filter(|seat| humans.contains(seat)).unwrap_or(humans[0]);
        let code = self.open_rematch(game, &humans, host);
        for seat in humans {
            self.send(&game.player(seat).connection_id, event("RematchReady", (&code,)));
        }
        self.close_table(&game.code);
        true
    }

    /// A lobby with the same people, bots, teams and settings.
    fn open_rematch(&self, game: &Game, humans: &[Seat], host: Seat) -> String {
        let mut lobbies = self.lobbies.lock();
        let mut lobby = Lobby::new(self.free_code(&lobbies), game.player(host).clone());
        lobby.is_public = game.is_public;
        lobby.update_settings(game.core.settings);
        for seat in 0..game.players.len() as Seat {
            let player = game.player(seat);
            if seat != host && (player.is_bot || humans.contains(&seat)) {
                lobby.add(player.clone());
            }
        }
        if game.core.settings.mode == GameMode::Siadany {
            for seat in 0..game.players.len() as Seat {
                if game.player(seat).is_bot || humans.contains(&seat) {
                    lobby.join_team(&game.player(seat).id, game.core.team_of(seat).0 as usize);
                }
            }
        }
        let code = lobby.code.clone();
        lobbies.insert(code.clone(), lobby);
        code
    }

    /// Writes everything still queued to disk.
    pub fn flush(&self) {
        if let Some(store) = &self.services.store {
            store.flush();
        }
        if let Some(logger) = &self.services.logger {
            logger.flush();
        }
    }
}

fn update(game: &Game, seat: Seat, ctx: &RawValue) -> Utf8Bytes {
    event("UpdateContext", (Update { game_ctx: ctx, user_ctx: game.user_context(seat) },))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn idle_lobby_expires_but_changes_reset_the_timer() {
        let hub = Hub::new(Services::default());
        let mut room = Lobby::new("TEST".into(), Player::human("c", "Ala", None));
        tokio::time::advance(IDLE_LIMIT - Duration::from_secs(60)).await;
        hub.tell_lobby(&mut room);
        hub.lobbies.lock().insert(room.code.clone(), room);
        tokio::time::advance(Duration::from_secs(120)).await;
        tokio::task::yield_now().await;
        assert!(hub.lobby_exists("TEST"));
        tokio::time::advance(IDLE_LIMIT).await;
        tokio::task::yield_now().await;
        assert!(!hub.lobby_exists("TEST"));
    }
}
