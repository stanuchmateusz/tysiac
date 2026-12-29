//! A room before its game starts.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::card::GameMode;
use crate::contexts::PlayerView;
use crate::game::{Player, RuleError, Settings};

const MAX_BOTS: usize = 3;
const MAX_PASSWORD: usize = 32;
const TEAM_SIZE: usize = 2;

const BOT_NAMES: &str = "Adam Ewa Kasia Marek Ania Tomek Ola Piotr Krzysztof Magda Bartek Agnieszka Michał Natalia \
Łukasz Karolina Paweł Justyna Marcin Monika Norbert Katarzyna Grzegorz Joanna Rafał Marta Szymon Alicja Jakub Julia \
Mateusz Zuzanna Wiktoria Kacper Aleksandra Filip Martyna Bartosz Grzyb Emilia Damian Patrycja Sebastian Gabriela \
Adrian Olga Maja Dominik Hanna Wojciech Kamil Zofia Tomasz Lena Artur Amelia Mariusz Ewelina Klaudia Sławomir Izabela \
Dawid Radosław Sandra Waldemar Elżbieta";

/// Settings as clients send and receive them.
#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub struct SettingsView {
    #[serde(default)]
    pub unlimited_win: bool,
    #[serde(default)]
    pub allow_raise: bool,
    #[serde(default)]
    pub game_mode: i64,
}

impl From<Settings> for SettingsView {
    fn from(s: Settings) -> Self {
        SettingsView { unlimited_win: s.unlimited_win, allow_raise: s.allow_raise, game_mode: s.mode as i64 }
    }
}

impl TryFrom<SettingsView> for Settings {
    type Error = RuleError;

    fn try_from(v: SettingsView) -> Result<Settings, RuleError> {
        let mode = GameMode::from_code(v.game_mode).ok_or(RuleError::new("Unknown game mode"))?;
        Ok(Settings { unlimited_win: v.unlimited_win, allow_raise: v.allow_raise, mode })
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LobbyContext<'a> {
    players: Vec<PlayerView<'a>>,
    team1: Vec<PlayerView<'a>>,
    team2: Vec<PlayerView<'a>>,
    code: &'a str,
    host: PlayerView<'a>,
    game_settings: SettingsView,
    is_public: bool,
    has_password: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LobbySummary {
    pub code: String,
    host_nickname: String,
    pub player_count: usize,
    pub max_players: usize,
    pub game_mode: u8,
    allow_raise: bool,
    unlimited_win: bool,
    team1_count: usize,
    team2_count: usize,
    pub has_password: bool,
    #[serde(flatten)]
    admin: Option<AdminDetails>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AdminDetails {
    is_public: bool,
    players: Vec<LobbyPlayer>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LobbyPlayer {
    nickname: String,
    is_bot: bool,
}

pub struct Lobby {
    pub code: String,
    pub settings: Settings,
    pub is_public: bool,
    pub password: Option<String>,
    /// Never empty: a lobby without humans is dropped.
    players: Vec<Player>,
    /// Player ids, in the order they sat down. Seats at the table alternate between the teams.
    teams: [Vec<String>; 2],
    host: String,
    banned: HashSet<String>,
}

impl Lobby {
    pub fn new(code: String, host: Player) -> Lobby {
        Lobby {
            code,
            settings: Settings::default(),
            is_public: false,
            password: None,
            host: host.id.clone(),
            players: vec![host],
            teams: Default::default(),
            banned: HashSet::new(),
        }
    }

    pub fn set_password(&mut self, password: Option<&str>) -> Result<(), RuleError> {
        check_password(password)?;
        self.password = password.map(str::trim).filter(|p| !p.is_empty()).map(str::to_owned);
        Ok(())
    }

    pub fn check_entry(&self, password: Option<&str>) -> Result<(), RuleError> {
        let Some(expected) = &self.password else { return Ok(()) };
        match password.map(str::trim).filter(|p| !p.is_empty()) {
            None => Err(RuleError::new("Room requires a password")),
            Some(given) if given != expected => Err(RuleError::new("Invalid room password")),
            Some(_) => Ok(()),
        }
    }

    pub fn players(&self) -> &[Player] {
        &self.players
    }

    pub fn by_connection(&self, connection_id: &str) -> Option<&Player> {
        self.players.iter().find(|p| p.connection_id == connection_id)
    }

    fn by_id(&self, id: &str) -> &Player {
        self.players.iter().find(|p| p.id == id).unwrap_or(&self.players[0])
    }

    pub fn is_host(&self, connection_id: &str) -> bool {
        self.by_id(&self.host).connection_id == connection_id
    }

    pub fn is_full(&self) -> bool {
        self.players.len() >= self.settings.mode.max_players()
    }

    pub fn has_humans(&self) -> bool {
        self.players.iter().any(|p| !p.is_bot)
    }

    pub fn update_settings(&mut self, settings: Settings) {
        self.settings = settings;
        if settings.mode == GameMode::Standard {
            self.teams = Default::default();
        }
    }

    /// False when the room is full or the player was kicked from it.
    pub fn add(&mut self, player: Player) -> bool {
        if self.banned.contains(&player.id) {
            return false;
        }
        // The same person in a second tab takes over their place.
        if let Some(known) = self.players.iter_mut().find(|p| p.id == player.id) {
            *known = player;
            return true;
        }
        if self.is_full() {
            return false;
        }
        self.players.push(player);
        true
    }

    pub fn remove(&mut self, connection_id: &str) -> Option<Player> {
        let at = self.players.iter().position(|p| p.connection_id == connection_id)?;
        let player = self.players.remove(at);
        self.leave_team(&player.id);
        if self.host == player.id
            && let Some(next) = self.players.iter().find(|p| !p.is_bot).or(self.players.first())
        {
            self.host = next.id.clone();
        }
        Some(player)
    }

    pub fn kick(&mut self, connection_id: &str) -> Option<Player> {
        let player = self.remove(connection_id)?;
        self.banned.insert(player.id.clone());
        Some(player)
    }

    pub fn leave_team(&mut self, player_id: &str) {
        for team in &mut self.teams {
            team.retain(|id| id != player_id);
        }
    }

    pub fn join_team(&mut self, player_id: &str, team: usize) {
        let full = self.teams[team].len() >= TEAM_SIZE;
        if self.settings.mode == GameMode::Siadany && !full && !self.teams[team].iter().any(|id| id == player_id) {
            self.leave_team(player_id);
            self.teams[team].push(player_id.to_owned());
        }
    }

    /// Fills free places with bots and returns how many came.
    pub fn add_bots(&mut self, rng: &mut fastrand::Rng) -> usize {
        let before = self.players.len();
        while !self.is_full() && self.players.iter().filter(|p| p.is_bot).count() < MAX_BOTS {
            let team = self.teams.iter().position(|t| t.len() < TEAM_SIZE);
            if self.settings.mode == GameMode::Siadany && team.is_none() {
                break;
            }
            // Bots are told apart by name, so no two in a room may share one.
            let taken = |name: &str| self.players.iter().any(|p| p.nickname == name);
            let names = BOT_NAMES.split(' ').map(|name| format!("BOT {name}")).filter(|name| !taken(name));
            let bot = Player::bot(rng.choice(names.collect::<Vec<_>>()).expect("more names than places"));
            if self.settings.mode == GameMode::Siadany {
                self.teams[team.unwrap_or(0)].push(bot.id.clone());
            }
            self.players.push(bot);
        }
        self.players.len() - before
    }

    pub fn shuffle(&mut self, rng: &mut fastrand::Rng) {
        if self.players.len() < 2 {
            return;
        }
        rng.shuffle(&mut self.players);
        if self.settings.mode == GameMode::Siadany {
            self.teams = Default::default();
            for (i, player) in self.players.iter().enumerate() {
                self.teams[i % 2].push(player.id.clone());
            }
        }
    }

    pub fn is_ready(&self) -> bool {
        match self.settings.mode {
            GameMode::Standard => (2..=3).contains(&self.players.len()),
            GameMode::Siadany => self.players.len() == 4 && self.teams.iter().all(|t| t.len() == TEAM_SIZE),
        }
    }

    /// Players in the order they sit at the table.
    pub fn seated(&self) -> Vec<Player> {
        match self.settings.mode {
            GameMode::Standard => self.players.clone(),
            GameMode::Siadany => (0..TEAM_SIZE)
                .flat_map(|i| self.teams.iter().filter_map(move |team| team.get(i)))
                .map(|id| self.by_id(id).clone())
                .collect(),
        }
    }

    pub fn context(&self) -> LobbyContext<'_> {
        let team = |i: usize| self.teams[i].iter().map(|id| self.by_id(id).into()).collect();
        LobbyContext {
            players: self.players.iter().map(PlayerView::from).collect(),
            team1: team(0),
            team2: team(1),
            code: &self.code,
            host: self.by_id(&self.host).into(),
            game_settings: self.settings.into(),
            is_public: self.is_public,
            has_password: self.password.is_some(),
        }
    }

    pub fn summary(&self, for_admin: bool) -> LobbySummary {
        LobbySummary {
            code: self.code.clone(),
            host_nickname: self.by_id(&self.host).nickname.clone(),
            player_count: self.players.len(),
            max_players: self.settings.mode.max_players(),
            game_mode: self.settings.mode as u8,
            allow_raise: self.settings.allow_raise,
            unlimited_win: self.settings.unlimited_win,
            team1_count: self.teams[0].len(),
            team2_count: self.teams[1].len(),
            has_password: self.password.is_some(),
            admin: for_admin.then(|| AdminDetails {
                is_public: self.is_public,
                players: self
                    .players
                    .iter()
                    .map(|p| LobbyPlayer { nickname: p.nickname.clone(), is_bot: p.is_bot })
                    .collect(),
            }),
        }
    }
}

pub fn check_password(password: Option<&str>) -> Result<(), RuleError> {
    match password {
        Some(p) if p.chars().count() > MAX_PASSWORD => Err(RuleError::new("Password too long")),
        _ => Ok(()),
    }
}

pub fn room_code(rng: &mut fastrand::Rng) -> String {
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    (0..8).map(|_| CHARS[rng.usize(..CHARS.len())] as char).collect()
}

/// Lobbies opened from a Discord channel, by channel id. The room itself appears when the host joins.
#[derive(Default)]
pub struct DiscordLobbies {
    by_channel: HashMap<String, DiscordLobby>,
}

#[derive(Clone)]
pub struct DiscordLobby {
    pub room_code: String,
    pub host: String,
    pub invited: HashSet<String>,
    pub created_at: i64,
}

impl DiscordLobby {
    pub fn may_join(&self, user: &str) -> bool {
        self.host == user || self.invited.contains(user)
    }
}

impl DiscordLobbies {
    /// `Err` holds the code of the lobby this channel already has.
    pub fn create(&mut self, channel: &str, host: &str, code: String) -> Result<(), String> {
        if let Some(existing) = self.by_channel.get(channel) {
            return Err(existing.room_code.clone());
        }
        let invited = HashSet::from([host.to_owned()]);
        let lobby = DiscordLobby {
            room_code: code,
            host: host.to_owned(),
            invited,
            created_at: chrono::Utc::now().timestamp(),
        };
        self.by_channel.insert(channel.to_owned(), lobby);
        Ok(())
    }

    pub fn get(&self, channel: &str) -> Option<&DiscordLobby> {
        self.by_channel.get(channel)
    }

    pub fn uses_code(&self, code: &str) -> bool {
        self.by_channel.values().any(|l| l.room_code == code)
    }

    pub fn invite(&mut self, channel: &str, users: impl IntoIterator<Item = String>) -> usize {
        let Some(lobby) = self.by_channel.get_mut(channel) else { return 0 };
        users.into_iter().filter(|user| lobby.invited.insert(user.clone())).count()
    }

    /// Only the host can close it.
    pub fn close(&mut self, channel: &str, user: &str) -> bool {
        let is_host = self.by_channel.get(channel).is_some_and(|l| l.host == user);
        is_host && self.by_channel.remove(channel).is_some()
    }

    pub fn close_room(&mut self, code: &str) {
        self.by_channel.retain(|_, l| l.room_code != code);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn human(name: &str) -> Player {
        Player::human(format!("c-{name}"), name, Some(name.into()))
    }

    fn lobby(names: &[&str], mode: GameMode) -> Lobby {
        let mut lobby = Lobby::new("ROOM1".into(), human(names[0]));
        lobby.update_settings(Settings { mode, ..Default::default() });
        for name in &names[1..] {
            assert!(lobby.add(human(name)));
        }
        lobby
    }

    #[test]
    fn password_guards_the_room() {
        let mut lobby = lobby(&["ala"], GameMode::Siadany);
        assert!(lobby.check_entry(None).is_ok());
        lobby.set_password(Some("  tajne ")).unwrap();
        assert_eq!(lobby.check_entry(None).unwrap_err().to_string(), "Room requires a password");
        assert_eq!(lobby.check_entry(Some("Tajne")).unwrap_err().to_string(), "Invalid room password");
        assert!(lobby.check_entry(Some(" tajne ")).is_ok());
        assert_eq!(lobby.set_password(Some(&"x".repeat(33))).unwrap_err().to_string(), "Password too long");
        assert!(lobby.password.is_some());
        lobby.set_password(Some("   ")).unwrap();
        assert!(lobby.check_entry(None).is_ok());
        let json = serde_json::to_value(lobby.context()).unwrap();
        assert_eq!(json["hasPassword"], false);
        assert!(json.get("password").is_none());
    }

    #[test]
    fn shuffle_splits_players_into_teams_and_keeps_the_host() {
        let mut rng = fastrand::Rng::with_seed(1);
        let mut four = lobby(&["a", "b", "c", "d"], GameMode::Siadany);
        four.shuffle(&mut rng);
        assert!(four.is_ready());
        assert!(four.is_host("c-a"));
        let mut three = lobby(&["a", "b", "c"], GameMode::Standard);
        three.shuffle(&mut rng);
        assert_eq!(three.players().len(), 3);
        assert!(three.teams.iter().all(Vec::is_empty));
        let mut one = lobby(&["a"], GameMode::Siadany);
        one.shuffle(&mut rng);
        assert!(one.teams.iter().all(Vec::is_empty));
    }

    #[test]
    fn bots_fill_the_table_with_distinct_names() {
        let mut rng = fastrand::Rng::with_seed(1);
        let mut siadany = lobby(&["ala"], GameMode::Siadany);
        siadany.join_team("ala", 1);
        assert_eq!(siadany.add_bots(&mut rng), 3);
        assert!(siadany.is_ready());
        let names: HashSet<_> = siadany.players().iter().map(|p| &p.nickname).collect();
        assert_eq!(names.len(), 4);
        // Seats alternate between the teams.
        assert_eq!(siadany.seated()[1].id, "ala");
        assert_eq!(lobby(&["ala"], GameMode::Standard).add_bots(&mut rng), 2);
    }

    #[test]
    fn kicked_players_stay_out_and_a_human_inherits_the_room() {
        let mut lobby = lobby(&["a", "b"], GameMode::Siadany);
        lobby.kick("c-b").unwrap();
        assert!(!lobby.add(human("b")));
        assert!(lobby.add(human("c")));
        lobby.remove("c-a").unwrap();
        assert!(lobby.is_host("c-c"));
        lobby.remove("c-c").unwrap();
        assert!(!lobby.has_humans());
    }
}
