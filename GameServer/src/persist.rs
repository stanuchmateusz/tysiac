//! One JSON checkpoint per active table, so a restart can resume it. The format is the one the
//! previous (.NET) server wrote.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::mpsc::{Receiver, Sender, SyncSender, channel, sync_channel};

use serde::{Deserialize, Deserializer, Serialize, Serializer};

use crate::card::{Card, GameMode, Suit, short};
use crate::game::{Game, PerTeam, Phase, Player, RuleError, Seat, Seats, Settings, Team};
use crate::telemetry::TrajectoryLogger;

macro_rules! named {
    ($module:ident, $kind:ty) => {
        mod $module {
            use super::*;

            pub fn serialize<S: Serializer>(value: &$kind, s: S) -> Result<S::Ok, S::Error> {
                s.serialize_str(value.name())
            }

            pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<$kind, D::Error> {
                let raw = String::deserialize(d)?;
                <$kind>::parse(&raw).ok_or_else(|| serde::de::Error::custom(format!("unknown value '{raw}'")))
            }
        }
    };
}

named!(phase_name, Phase);
named!(mode_name, GameMode);

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedTable {
    pub room_code: String,
    pub game_id: String,
    #[serde(default)]
    started: Option<std::time::SystemTime>,
    #[serde(default)]
    history: Vec<crate::game::MoveRecord>,
    #[serde(default)]
    last_activity: Option<std::time::SystemTime>,
    #[serde(default)]
    is_public: bool,
    #[serde(with = "phase_name")]
    phase: Phase,
    #[serde(default)]
    round_idx: i32,
    #[serde(default)]
    step_idx: i32,
    #[serde(default)]
    unlimited_win: bool,
    #[serde(default)]
    allow_raise: bool,
    #[serde(with = "mode_name")]
    game_mode: GameMode,
    players: Vec<PersistedSeat>,
    #[serde(default, with = "short::list")]
    table: Vec<Card>,
    #[serde(default)]
    turn_queue: Vec<Seat>,
    #[serde(default)]
    original_turn_queue: Vec<Seat>,
    bet: i32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    trump: Option<Suit>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    queued_trump: Option<Suit>,
    #[serde(default)]
    bid_winner_seat: Seat,
    #[serde(default, with = "short::list")]
    musik: Vec<Card>,
    #[serde(default)]
    passed_seats: Vec<Seat>,
    #[serde(default)]
    scores_top_first: HashMap<String, Vec<i32>>,
    #[serde(default)]
    round_points: PerTeam<i32>,
    #[serde(default)]
    team_won_any_take: PerTeam<bool>,
    #[serde(default)]
    played: Vec<PersistedPlayed>,
    #[serde(default)]
    given: Vec<PersistedGiven>,
    #[serde(default)]
    melds: Vec<PersistedMeld>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PersistedSeat {
    seat: Seat,
    player_id: String,
    nickname: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    avatar: Option<String>,
    #[serde(default)]
    is_bot: bool,
    #[serde(default, with = "short::list")]
    hand: Vec<Card>,
}

#[derive(Serialize, Deserialize)]
struct PersistedPlayed {
    seat: Seat,
    #[serde(with = "short")]
    card: Card,
}

#[derive(Serialize, Deserialize)]
struct PersistedGiven {
    from: Seat,
    to: Seat,
    #[serde(with = "short")]
    card: Card,
}

#[derive(Serialize, Deserialize)]
struct PersistedMeld {
    suit: Suit,
    team: Team,
}

fn fill<T, const N: usize>(items: impl IntoIterator<Item = T>) -> arrayvec::ArrayVec<T, N> {
    items.into_iter().take(N).collect()
}

impl PersistedTable {
    pub fn of(game: &Game) -> PersistedTable {
        let core = &game.core;
        let round = &core.round;
        PersistedTable {
            room_code: game.code.clone(),
            game_id: game.game_id.clone(),
            started: game.started,
            history: game.history.clone(),
            last_activity: Some(game.last_activity),
            is_public: game.is_public,
            phase: core.phase,
            round_idx: core.round_idx,
            step_idx: game.step_idx,
            unlimited_win: core.settings.unlimited_win,
            allow_raise: core.settings.allow_raise,
            game_mode: core.settings.mode,
            players: game
                .players
                .iter()
                .enumerate()
                .map(|(i, p)| PersistedSeat {
                    seat: i as Seat,
                    player_id: p.id.clone(),
                    nickname: p.nickname.clone(),
                    avatar: p.avatar.clone(),
                    is_bot: p.is_bot,
                    hand: core.hands[i].to_vec(),
                })
                .collect(),
            table: round.table.to_vec(),
            turn_queue: round.queue.to_vec(),
            original_turn_queue: round.lead.to_vec(),
            bet: round.bet,
            trump: round.trump,
            queued_trump: round.queued_trump,
            bid_winner_seat: round.bid_winner,
            musik: round.musik.to_vec(),
            passed_seats: round.passed.to_vec(),
            scores_top_first: core
                .teams()
                .map(|t| (t.name().to_owned(), core.scores[t.0 as usize].iter().rev().copied().collect()))
                .collect(),
            round_points: PerTeam::from_fn(core.team_count(), |t| round.points[t.0 as usize]),
            team_won_any_take: PerTeam::from_fn(core.team_count(), |t| round.won_take[t.0 as usize]),
            played: round.played.iter().map(|&(seat, card)| PersistedPlayed { seat, card }).collect(),
            given: round.given.iter().map(|&(from, to, card)| PersistedGiven { from, to, card }).collect(),
            melds: round.melds.iter().map(|&(suit, team)| PersistedMeld { suit, team }).collect(),
        }
    }

    pub fn restore(mut self, logger: Option<Arc<TrajectoryLogger>>) -> Result<Game, RuleError> {
        self.players.sort_by_key(|p| p.seat);
        let settings =
            Settings { unlimited_win: self.unlimited_win, allow_raise: self.allow_raise, mode: self.game_mode };
        let players = self
            .players
            .iter()
            .map(|seat| Player {
                id: seat.player_id.clone(),
                avatar: seat.avatar.clone(),
                ..if seat.is_bot { Player::bot(&*seat.nickname) } else { Player::human("", &*seat.nickname, None) }
            })
            .collect();
        let mut game = Game::new(self.room_code, players, settings, self.is_public, logger)?;
        if let Some(time) = self.last_activity {
            game.last_activity = time;
        }
        if !self.game_id.trim().is_empty() {
            game.game_id = self.game_id;
        }
        game.started = self.started;
        game.history = self.history;
        game.step_idx = self.step_idx;

        let core = &mut game.core;
        let seats = core.seats as Seat;
        core.phase = self.phase;
        core.round_idx = self.round_idx;
        for (hand, saved) in core.hands.iter_mut().zip(self.players) {
            *hand = fill(saved.hand);
        }
        for team in core.teams() {
            if let Some(scores) = self.scores_top_first.get(team.name()).filter(|s| !s.is_empty()) {
                core.scores[team.0 as usize] = scores.iter().rev().copied().collect();
            }
        }

        let valid = |list: Vec<Seat>| -> Seats { fill(list.into_iter().filter(|s| *s < seats)) };
        let round = &mut core.round;
        round.bet = self.bet;
        round.trump = self.trump;
        round.queued_trump = self.queued_trump;
        round.bid_winner = if self.bid_winner_seat < seats { self.bid_winner_seat } else { 0 };
        round.table = fill(self.table);
        round.musik = fill(self.musik);
        round.passed = valid(self.passed_seats);
        round.queue = valid(self.turn_queue);
        let lead = valid(self.original_turn_queue);
        if lead.len() == seats as usize {
            round.lead = lead;
        }
        for i in 0..4 {
            round.points[i] = self.round_points.get(Team(i as u8)).unwrap_or(0);
            round.won_take[i] = self.team_won_any_take.get(Team(i as u8)).unwrap_or(false);
        }
        round.played = fill(self.played.into_iter().map(|p| (p.seat, p.card)));
        round.given = fill(self.given.into_iter().map(|g| (g.from, g.to, g.card)));
        round.melds = fill(self.melds.into_iter().map(|m| (m.suit, m.team)));
        core.repair_queue();

        game.mark_humans_away();
        Ok(game)
    }
}

enum Job {
    Save(String, Vec<u8>),
    Delete(String),
    Flush(SyncSender<()>),
}

/// Writes checkpoints from its own thread. Only the newest state of a room is written when saves
/// pile up faster than the disk takes them.
pub struct TableStore {
    dir: PathBuf,
    jobs: Sender<Job>,
}

impl TableStore {
    pub fn open(dir: impl Into<PathBuf>) -> std::io::Result<TableStore> {
        let dir = dir.into();
        std::fs::create_dir_all(&dir)?;
        tracing::info!(dir = %dir.display(), "Table checkpoints");
        let (jobs, receiver) = channel();
        let target = dir.clone();
        std::thread::Builder::new().name("table-store".into()).spawn(move || run_jobs(&target, receiver))?;
        Ok(TableStore { dir, jobs })
    }

    pub fn save(&self, game: &Game) {
        match serde_json::to_vec(&PersistedTable::of(game)) {
            Ok(json) => {
                let _ = self.jobs.send(Job::Save(file_name(&game.code), json));
            }
            Err(error) => tracing::warn!(room = game.code, %error, "Failed to persist a table"),
        }
    }

    pub fn delete(&self, code: &str) {
        let _ = self.jobs.send(Job::Delete(file_name(code)));
    }

    pub fn flush(&self) {
        let (done, wait) = sync_channel(1);
        if self.jobs.send(Job::Flush(done)).is_ok() {
            let _ = wait.recv();
        }
    }

    pub fn load_all(&self) -> Vec<PersistedTable> {
        let Ok(entries) = std::fs::read_dir(&self.dir) else { return Vec::new() };
        entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.extension().is_some_and(|e| e == "json"))
            .filter_map(|path| {
                let table = std::fs::read(&path)
                    .map_err(anyhow::Error::from)
                    .and_then(|raw| {
                        let mut saved = serde_json::from_slice::<PersistedTable>(&raw)?;
                        if saved.last_activity.is_none() {
                            saved.last_activity = Some(path.metadata()?.modified()?);
                        }
                        Ok(saved)
                    });
                table
                    .map_err(|error| tracing::warn!(path = %path.display(), %error, "Skipping an unreadable table"))
                    .ok()
            })
            .filter(|table| !table.room_code.trim().is_empty())
            .collect()
    }
}

fn file_name(code: &str) -> String {
    let safe: String = code.chars().filter(char::is_ascii_alphanumeric).collect();
    if safe.is_empty() { "room".into() } else { safe }
}

fn run_jobs(dir: &Path, receiver: Receiver<Job>) {
    while let Ok(first) = receiver.recv() {
        let mut latest: HashMap<String, Option<Vec<u8>>> = HashMap::new();
        let mut waiting = Vec::new();
        for job in std::iter::once(first).chain(receiver.try_iter()) {
            match job {
                Job::Save(name, json) => drop(latest.insert(name, Some(json))),
                Job::Delete(name) => drop(latest.insert(name, None)),
                Job::Flush(done) => waiting.push(done),
            }
        }
        for (name, json) in latest {
            let path = dir.join(format!("{name}.json"));
            let result = match json {
                Some(json) => {
                    let tmp = dir.join(format!("{name}.json.tmp"));
                    std::fs::write(&tmp, json).and_then(|()| std::fs::rename(&tmp, &path))
                }
                None => match std::fs::remove_file(&path) {
                    Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error),
                    _ => Ok(()),
                },
            };
            if let Err(error) = result {
                tracing::warn!(path = %path.display(), %error, "Failed to write a table checkpoint");
            }
        }
        for done in waiting {
            let _ = done.send(());
        }
    }
}
