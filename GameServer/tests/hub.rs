//! Drives the hub the way browsers do: requests in, events out.

use std::sync::Arc;
use std::time::Duration;

use serde_json::{Value, json};
use tysiac::hub::{Connection, Hub, Inbox, Pace, Services};
use tysiac::persist::TableStore;

struct Client {
    hub: Arc<Hub>,
    conn: Connection,
    inbox: Inbox,
    next: u64,
    /// Events not looked at yet.
    seen: Vec<(String, Value)>,
}

fn hub() -> Arc<Hub> {
    with(Services::default())
}

fn with(services: Services) -> Arc<Hub> {
    let pace = Pace { before_bot: Duration::ZERO, after_trick: Duration::ZERO };
    Hub::new(Services { pace, admin_token: Some("secret".into()), ..services })
}

impl Client {
    fn new(hub: &Arc<Hub>, name: &str) -> Client {
        let id = uuid::Uuid::new_v4().simple().to_string();
        let conn = Connection { id, guest_id: Some(name.into()), ..Default::default() };
        let mut inbox = hub.connect(&conn);
        let hello: Value = serde_json::from_str(&inbox.messages.try_recv().unwrap()).unwrap();
        assert_eq!(hello["c"], conn.id);
        Client { hub: hub.clone(), conn, inbox, next: 0, seen: Vec::new() }
    }

    async fn call(&mut self, method: &str, args: Value) -> Result<Value, String> {
        self.next += 1;
        let request = json!({"i": self.next, "m": method, "a": args}).to_string();
        self.hub.handle(&self.conn, &request).await;
        loop {
            let message = self.receive().await;
            if message["i"] == self.next {
                return match message["x"].as_str() {
                    Some(error) => Err(error.to_owned()),
                    None => Ok(message["r"].clone()),
                };
            }
            self.remember(message);
        }
    }

    async fn ok(&mut self, method: &str, args: Value) -> Value {
        self.call(method, args).await.unwrap_or_else(|error| panic!("{method}: {error}"))
    }

    async fn receive(&mut self) -> Value {
        let message = tokio::time::timeout(Duration::from_secs(5), self.inbox.messages.recv()).await;
        serde_json::from_str(&message.expect("a message in time").expect("an open connection")).unwrap()
    }

    fn remember(&mut self, message: Value) {
        if let Some(name) = message["e"].as_str() {
            self.seen.push((name.to_owned(), message["a"].clone()));
        }
    }

    /// The first argument of the next event called `name`. Drops the ones before it.
    async fn event(&mut self, name: &str) -> Value {
        loop {
            if let Some(at) = self.seen.iter().position(|(n, _)| n == name) {
                return self.seen.drain(..=at).next_back().unwrap().1[0].clone();
            }
            let message = self.receive().await;
            self.remember(message);
        }
    }

    async fn create_room(&mut self, name: &str) -> String {
        self.ok("CreateRoom", json!([name, true, "cat", null])).await;
        self.event("RoomCreated").await.as_str().unwrap().to_owned()
    }

    /// Plays until the match ends. Checks that nobody else's cards ever arrive.
    async fn play_to_the_end(&mut self, code: &str) -> Vec<Value> {
        let mut summaries = Vec::new();
        self.ok("GetGameContext", json!([code])).await;
        loop {
            let ctx = loop {
                let (name, args) = if self.seen.is_empty() {
                    let message = self.receive().await;
                    self.remember(message);
                    continue;
                } else {
                    self.seen.remove(0)
                };
                match &*name {
                    "UpdateContext" => break args[0].clone(),
                    "RoundSummary" => summaries.push(args[0].clone()),
                    _ => {}
                }
            };
            let (game, user) = (&ctx["gameCtx"], &ctx["userCtx"]);
            assert_eq!(ctx.to_string().matches("\"hand\"").count(), 1);
            if game["gamePhase"] == 4 {
                return summaries;
            }
            let mine = game["currentPlayer"]["connectionId"] == user["me"]["connectionId"];
            // Later updates are already waiting: this one is out of date.
            if !mine || self.seen.iter().any(|(name, _)| name == "UpdateContext") {
                continue;
            }
            let hand: Vec<&str> =
                user["hand"].as_array().unwrap().iter().map(|c| c["shortName"].as_str().unwrap()).collect();
            match game["gamePhase"].as_u64().unwrap() {
                1 | 6 => drop(self.call("PassBid", json!([code])).await),
                2 => {
                    let counts = user["otherPlayersCards"].as_array().unwrap();
                    let least = (0..counts.len()).min_by_key(|i| counts[*i].as_u64()).unwrap();
                    let target = user["otherPlayers"][least]["connectionId"].clone();
                    self.ok("GiveCard", json!([code, hand[0], target])).await;
                }
                3 => {
                    for card in hand {
                        if self.call("PlayCard", json!([code, card])).await.is_ok() {
                            break;
                        }
                    }
                }
                _ => {}
            }
        }
    }
}

#[tokio::test]
async fn a_whole_match_with_bots_and_a_rematch() {
    let hub = hub();
    let mut ala = Client::new(&hub, "ala-id");
    let code = ala.create_room("Ala").await;
    ala.ok("JoinTeam", json!([code, false])).await;
    ala.ok("UpdateRoomSettings", json!([code, {"unlimitedWin": true, "allowRaise": true, "gameMode": 0}])).await;
    ala.ok("AddBots", json!([code])).await;
    ala.ok("StartRoom", json!([code])).await;
    ala.event("GameStarted").await;

    let mut watcher = Client::new(&hub, "watcher");
    watcher.ok("WatchGame", json!([code])).await;
    let watched = watcher.event("PublicSpectatorUpdate").await;
    assert_eq!((&watched["players"][0]["hand"], &watched["remainingDeck"]), (&json!([]), &Value::Null));
    assert_eq!(watcher.call("PassBid", json!([code])).await, Err(format!("Player not found in room {code}")));

    let summaries = ala.play_to_the_end(&code).await;
    assert!(!summaries.is_empty());
    assert!(summaries[0]["roundBet"].as_i64().unwrap() >= 100);

    ala.ok("VoteRematch", json!([code, true])).await;
    let next = ala.event("RematchReady").await;
    assert_ne!(next, code);
    ala.ok("GetLobbyContext", json!([next])).await;
    let lobby = ala.event("LobbyUpdate").await;
    assert_eq!((lobby["players"].as_array().unwrap().len(), &lobby["host"]["nickname"]), (4, &json!("Ala")));
    assert!(lobby["team2"].as_array().unwrap().iter().any(|p| p["nickname"] == "Ala"));
    assert_eq!(lobby["gameSettings"], json!({"unlimitedWin": true, "allowRaise": true, "gameMode": 0}));
    assert_eq!(ala.call("GetGameContext", json!([code])).await, Err("Game not found".into()));
}

#[tokio::test]
async fn lobby_rules() {
    let hub = hub();
    let (mut ala, mut ola) = (Client::new(&hub, "ala"), Client::new(&hub, "ola"));
    assert_eq!(ala.call("CreateRoom", json!(["<b>", true, null])).await, Err("Invalid nickname".into()));
    let code = ala.create_room("Ala").await;
    ala.ok("SetLobbyPassword", json!([code, " tajne "])).await;
    assert_eq!(ala.ok("GetLobbyPassword", json!([code])).await, "tajne");

    let listed = ola.ok("GetPublicLobbies", json!([])).await;
    assert_eq!(
        (&listed[0]["code"], &listed[0]["hasPassword"], listed[0].get("players")),
        (&json!(code), &json!(true), None)
    );
    let join = |password: Value| json!([code, "Ola", null, password]);
    assert_eq!(ola.call("JoinRoom", join(Value::Null)).await, Err("Room requires a password".into()));
    assert_eq!(ola.call("JoinRoom", join(json!("x"))).await, Err("Invalid room password".into()));
    ola.ok("JoinRoom", join(json!("tajne"))).await;
    assert_eq!(ola.event("RoomJoined").await, code);

    for (method, args, refusal) in [
        ("GetLobbyPassword", json!([code]), "Only host can view room password"),
        ("AddBots", json!([code]), "Only host can add bots!"),
        ("ShuffleTeams", json!([code]), "Only host can shuffle teams"),
        ("StartRoom", json!([code]), "Only host can start the game"),
        ("AddBots", json!(["NOPE"]), "Room not found"),
        ("AddBots", json!([7]), "Invalid arguments"),
        ("Explode", json!([]), "Unknown method Explode"),
    ] {
        assert_eq!(ola.call(method, args).await, Err(refusal.into()), "{method}");
    }
    assert_eq!(ala.call("StartRoom", json!([code])).await, Err("Not enough players to start the game".into()));

    // Teams are chosen by the caller, for the caller.
    ola.ok("JoinTeam", json!([code, true])).await;
    ala.ok("KickPlayer", json!([code, ola.conn.id])).await;
    ola.event("Kicked").await;
    assert_eq!(ola.call("JoinRoom", join(json!("tajne"))).await, Err("Room is full".into()));
    hub.disconnect(&ala.conn);
    assert_eq!(ola.ok("GetPublicLobbies", json!([])).await, json!([]));
}

#[tokio::test]
async fn admin_calls_need_the_token() {
    let hub = hub();
    let mut client = Client::new(&hub, "x");
    let code = client.create_room("Ala").await;
    assert_eq!(client.ok("AdminValidateToken", json!(["wrong!"])).await, false);
    assert_eq!(client.ok("AdminValidateToken", json!(["secret"])).await, true);
    for method in ["AdminGetAllLobbies", "AdminGetAllGames", "AdminListGameLogs", "AdminSpectateGame"] {
        assert_eq!(client.call(method, json!([null, code])).await, Err("Unauthorized".into()), "{method}");
    }
    let lobbies = client.ok("AdminGetAllLobbies", json!(["secret"])).await;
    assert_eq!(lobbies[0]["players"], json!([{"nickname": "Ala", "isBot": false}]));
    assert_eq!(client.ok("AdminGetAllGames", json!(["secret"])).await, json!([]));
}

async fn two_player_game(hub: &Arc<Hub>) -> (Client, Client, String) {
    let (mut ala, mut ola) = (Client::new(hub, "ala"), Client::new(hub, "ola"));
    let code = ala.create_room("Ala").await;
    ala.ok("UpdateRoomSettings", json!([code, {"gameMode": 1}])).await;
    ola.ok("JoinRoom", json!([code, "Ola", null])).await;
    ala.ok("StartRoom", json!([code])).await;
    (ala, ola, code)
}

#[tokio::test]
async fn players_return_to_their_seat() {
    let hub = hub();
    let (mut ala, ola, code) = two_player_game(&hub).await;
    ala.event("UpdateContext").await;
    hub.disconnect(&ola.conn);
    let ctx = ala.event("UpdateContext").await;
    assert_eq!(ctx["gameCtx"]["disconnectedPlayers"][0]["nickname"], "Ola");

    let mut back = Client::new(&hub, "ola");
    assert_eq!(back.event("ReconnectState").await, code);
    let ctx = back.event("UpdateContext").await;
    assert_eq!(ctx["userCtx"]["hand"].as_array().unwrap().len(), 11);
    assert_eq!(ala.event("UpdateContext").await["gameCtx"]["disconnectedPlayers"], json!([]));
    assert_eq!(back.call("PassBid", json!([code])).await, Err("It's not your turn".into()));

    back.ok("LeaveGame", json!([code])).await;
    assert_eq!(ala.event("LeaveGame").await, "Ola");
    ala.ok("LeaveGame", json!([code])).await;
    assert_eq!(ala.call("GetGameContext", json!([code])).await, Err("Game not found".into()));
}

#[tokio::test]
async fn tables_survive_a_restart() {
    let dir = std::env::temp_dir().join(format!("tysiac-tables-{}", uuid::Uuid::new_v4()));
    let start = || with(Services { store: Some(TableStore::open(&dir).unwrap()), ..Default::default() });
    let hub = start();
    let (mut ala, _ola, code) = two_player_game(&hub).await;
    ala.ok("PlaceBid", json!([code, 130])).await;
    ala.ok("GetGameContext", json!([code])).await;
    hub.flush();

    let hub = start();
    let mut back = Client::new(&hub, "ala");
    assert_eq!(back.event("ReconnectState").await, code);
    let ctx = back.event("UpdateContext").await;
    assert_eq!(ctx["gameCtx"]["currentBet"], 130);
    assert_eq!(ctx["gameCtx"]["currentPlayer"]["nickname"], "Ola");
    let mut ola = Client::new(&hub, "ola");
    ola.event("ReconnectState").await;
    ola.ok("PassBid", json!([code])).await;

    back.ok("LeaveGame", json!([code])).await;
    ola.ok("LeaveGame", json!([code])).await;
    hub.flush();
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn a_client_that_stops_reading_is_dropped() {
    let hub = hub();
    let mut ala = Client::new(&hub, "ala");
    let code = ala.create_room("Ala").await;
    let request = json!({"i": 1, "m": "GetLobbyContext", "a": [code]}).to_string();
    for _ in 0..300 {
        hub.handle(&ala.conn, &request).await;
    }
    tokio::time::timeout(Duration::from_secs(1), ala.inbox.closed.notified()).await.expect("told to close");
}

#[tokio::test]
async fn discord_channel_lobbies() {
    use tysiac::discord_bot::answer;
    let hub = hub();
    let command = |name: &str, user: &str, options: Value| {
        let options = json!([{"name": name, "options": options}]);
        json!({"channel_id": "77", "member": {"user": {"id": user}}, "data": {"name": "lobby", "options": options}})
    };
    let run = |name: &str, user: &str| answer(&hub, &command(name, user, json!([])));
    let (mut host, mut guest) = (Client::new(&hub, "host"), Client::new(&hub, "guest"));

    assert!(run("join", "guest").text.contains("/lobby create"));
    let created = run("create", "host");
    assert!(!created.private);
    let code = created.text.split("**").nth(1).unwrap().to_owned();
    assert!(run("create", "guest").text.contains(&code));
    let join = |name: &str| json!(["77", name, null]);
    let refused = Err("Not authorized to join this Discord lobby".into());
    assert_eq!(guest.call("JoinDiscordChannelLobby", join("Gosc")).await, refused);
    run("join", "guest");
    let refused = Err("Host must join first to create the lobby".into());
    assert_eq!(guest.call("JoinDiscordChannelLobby", join("Gosc")).await, refused);
    assert!(run("info", "guest").text.contains("oczekiwanie na Activity"));
    host.ok("JoinDiscordChannelLobby", join("Host")).await;
    assert_eq!(host.event("RoomCreated").await, code);
    guest.ok("JoinDiscordChannelLobby", join("Gosc")).await;
    assert_eq!(guest.event("RoomJoined").await, code);

    let invited = answer(&hub, &command("invite", "host", json!([{"name": "user", "value": "9"}])));
    assert!(invited.text.contains("Zaproszono 1 graczy") && invited.text.contains("<@9>"));
    assert!(run("info", "guest").text.contains("Zaproszeni: 3"));
    assert!(run("close", "guest").text.contains("Tylko host"));
    assert!(run("close", "host").text.contains("zostało zamknięte"));
    assert!(run("list", "x").text.contains("Brak publicznych lobby"));
}
