//! Lists and replays games from the trajectory log.
//!
//! The log only grows, so an index remembers for every game where its lines are. Listing reads just
//! what was appended since last time, and a replay reads only the part of a file its game is in.

use std::collections::{BTreeMap, HashMap};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::ops::Range;
use std::path::PathBuf;

use chrono::{DateTime, FixedOffset};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;

use crate::card::{GameMode, Suit};
use crate::contexts::{GameContext, GamePlayerSummary, PlayerView, SpectatorContext, SpectatorPlayer, trump_code};
use crate::game::{PerTeam, Phase, Seat, Team};
use crate::telemetry::{Event, GameResult, Oracle, SeatHand, serialize_ts};

type Timestamp = DateTime<FixedOffset>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLogList {
    pub logging_enabled: bool,
    pub games: Vec<GameLogSummary>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLogSummary {
    pub game_id: String,
    pub room_code: String,
    #[serde(serialize_with = "serialize_ts")]
    pub started_at: Timestamp,
    #[serde(serialize_with = "serialize_ts")]
    pub last_event_at: Timestamp,
    pub game_mode: u8,
    pub players: Vec<GamePlayerSummary>,
    pub finished: bool,
    pub final_scores: Option<PerTeam<i32>>,
    pub winning_teams: Option<Vec<Team>>,
}

/// A replay as JSON, which can be large, so it is not kept as a tree of objects.
pub struct Replay {
    pub json: Box<RawValue>,
    pub finished: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ReplayView<'a> {
    game_id: &'a str,
    room_code: &'a str,
    game_mode: u8,
    frames: Vec<Frame<'a>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Frame<'a> {
    #[serde(serialize_with = "serialize_ts")]
    ts: Timestamp,
    event_type: &'a str,
    round_idx: i32,
    step_idx: i32,
    caption: String,
    leader_connection_id: String,
    spectator: SpectatorContext<'a>,
    score_history: BTreeMap<&'static str, Vec<i32>>,
}

/// The few fields the index needs. The rest of the line is skipped, not built.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Head<'a> {
    #[serde(borrow)]
    event_type: std::borrow::Cow<'a, str>,
    ts: Timestamp,
    #[serde(borrow)]
    game_id: std::borrow::Cow<'a, str>,
    #[serde(borrow, default)]
    room_code: std::borrow::Cow<'a, str>,
    #[serde(borrow, default)]
    game_mode: std::borrow::Cow<'a, str>,
    #[serde(borrow, default)]
    oracle: Option<&'a RawValue>,
    #[serde(borrow, default)]
    game: Option<&'a RawValue>,
}

struct Indexed {
    room_code: String,
    mode: GameMode,
    first: Timestamp,
    last: Timestamp,
    seats: Vec<SeatHand>,
    result: Option<Option<GameResult>>,
    /// Which bytes of which files to read, in log order.
    parts: Vec<(String, Range<u64>)>,
}

#[derive(Default)]
struct Index {
    /// Bytes indexed so far, by file name.
    files: HashMap<String, u64>,
    games: HashMap<String, Indexed>,
}

pub struct ReplayReader {
    dir: PathBuf,
    logging_enabled: bool,
    index: Mutex<Index>,
}

impl ReplayReader {
    pub fn new(dir: impl Into<PathBuf>, logging_enabled: bool) -> Self {
        ReplayReader { dir: dir.into(), logging_enabled, index: Default::default() }
    }

    pub fn list(&self) -> GameLogList {
        let mut index = self.index.lock();
        self.refresh(&mut index);
        let mut games: Vec<GameLogSummary> = index
            .games
            .iter()
            .map(|(id, game)| GameLogSummary {
                game_id: id.clone(),
                room_code: game.room_code.clone(),
                started_at: game.first,
                last_event_at: game.last,
                game_mode: game.mode as u8,
                players: game
                    .seats
                    .iter()
                    .map(|s| GamePlayerSummary {
                        nickname: display_name(s),
                        is_bot: s.is_bot,
                        team: s.team.map(|t| t.0),
                    })
                    .collect(),
                finished: game.result.is_some(),
                final_scores: game.result.iter().flatten().next().map(|r| r.final_scores),
                winning_teams: game.result.iter().flatten().next().map(|r| r.winning_teams.clone()),
            })
            .collect();
        games.sort_by_key(|g| std::cmp::Reverse(g.started_at));
        GameLogList { logging_enabled: self.logging_enabled, games }
    }

    pub fn replay(&self, game_id: &str) -> Option<Replay> {
        let parts = {
            let mut index = self.index.lock();
            self.refresh(&mut index);
            index.games.get(game_id)?.parts.clone()
        };
        let id = memchr::memmem::Finder::new(game_id);
        let mut events: Vec<Event> = Vec::new();
        for (name, range) in parts {
            let bytes = self.read(&name, range).ok()?;
            let lines = bytes.split(|b| *b == b'\n').filter(|line| id.find(line).is_some());
            events.extend(
                lines
                    .filter_map(|line| serde_json::from_slice::<Event>(line).ok())
                    .filter(|ev| ev.game_id == game_id && ev.oracle.is_some()),
            );
        }
        events.sort_by_key(|ev| ev.ts);
        let first = events.first()?;

        let mut history: BTreeMap<&'static str, Vec<i32>> = BTreeMap::new();
        let mut frames = Vec::with_capacity(events.len());
        for ev in &events {
            if let ("round_end", Some(round)) = (&*ev.event_type, &ev.round) {
                for (team, total) in round.team_score_after.iter() {
                    history.entry(team.name()).or_default().push(total);
                }
            }
            frames.push(frame(ev, ev.oracle.as_ref()?, history.clone()));
        }
        let view = ReplayView {
            game_id: &first.game_id,
            room_code: &first.room_code,
            game_mode: mode_of(&first.game_mode) as u8,
            frames,
        };
        Some(Replay {
            json: serde_json::value::to_raw_value(&view).ok()?,
            finished: events.last().is_some_and(|ev| ev.event_type == "game_end"),
        })
    }

    fn read(&self, name: &str, range: Range<u64>) -> std::io::Result<Vec<u8>> {
        let mut file = File::open(self.dir.join(name))?;
        file.seek(SeekFrom::Start(range.start))?;
        let size = range.end - range.start;
        let mut bytes = Vec::with_capacity(size as usize);
        file.take(size).read_to_end(&mut bytes)?;
        Ok(bytes)
    }

    fn refresh(&self, index: &mut Index) {
        let mut files: Vec<(String, u64)> = std::fs::read_dir(&self.dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| Some((e.file_name().into_string().ok()?, e.metadata().ok()?.len())))
            .filter(|(name, _)| name.ends_with(".jsonl"))
            .collect();
        files.sort();
        // A file that shrank or disappeared was edited by hand: start over.
        let sizes: HashMap<&str, u64> = files.iter().map(|(name, len)| (&**name, *len)).collect();
        if index.files.iter().any(|(name, seen)| sizes.get(&**name).is_none_or(|len| len < seen)) {
            *index = Index::default();
        }
        for (name, len) in files {
            let seen = index.files.get(&name).copied().unwrap_or(0);
            if len == seen {
                continue;
            }
            match self.read(&name, seen..len) {
                Ok(bytes) => {
                    let done = index_lines(index, &name, seen, &bytes);
                    index.files.insert(name, done);
                }
                Err(error) => tracing::warn!(file = name, %error, "Failed to read a game log"),
            }
        }
    }
}

/// Indexes the complete lines in `bytes` and returns the offset after the last of them.
fn index_lines(index: &mut Index, name: &str, start: u64, bytes: &[u8]) -> u64 {
    let mut at = 0;
    while let Some(length) = memchr::memchr(b'\n', &bytes[at..]) {
        let line = &bytes[at..at + length];
        let range = start + at as u64..start + (at + length + 1) as u64;
        at += length + 1;
        let Ok(head) = serde_json::from_slice::<Head>(line) else { continue };
        if head.game_id.trim().is_empty() {
            continue;
        }
        let game = index.games.entry(head.game_id.into_owned()).or_insert_with(|| Indexed {
            room_code: head.room_code.into_owned(),
            mode: mode_of(&head.game_mode),
            first: head.ts,
            last: head.ts,
            seats: Vec::new(),
            result: None,
            parts: Vec::new(),
        });
        game.first = game.first.min(head.ts);
        game.last = game.last.max(head.ts);
        if game.seats.is_empty()
            && let Some(oracle) = head.oracle.and_then(|raw| serde_json::from_str::<Oracle>(raw.get()).ok())
        {
            game.seats = oracle.seats;
            game.seats.sort_by_key(|s| s.seat);
        }
        if head.event_type == "game_end" {
            game.result = Some(head.game.and_then(|raw| serde_json::from_str(raw.get()).ok()));
        }
        match game.parts.last_mut() {
            Some((file, part)) if file == name => part.end = range.end,
            _ => game.parts.push((name.to_owned(), range)),
        }
    }
    start + at as u64
}

fn mode_of(raw: &str) -> GameMode {
    GameMode::parse(raw).unwrap_or(GameMode::Siadany)
}

fn seat_id(seat: Seat) -> String {
    format!("seat-{seat}")
}

fn display_name(seat: &SeatHand) -> String {
    match seat.nickname.as_deref().filter(|n| !n.trim().is_empty()) {
        Some(name) => name.into(),
        None if seat.is_bot => "Bot".into(),
        None => format!("Seat {}", seat.seat),
    }
}

fn frame<'a>(ev: &'a Event, oracle: &'a Oracle, score_history: BTreeMap<&'static str, Vec<i32>>) -> Frame<'a> {
    let mut seats: Vec<&SeatHand> = oracle.seats.iter().collect();
    seats.sort_by_key(|s| s.seat);
    let view = |s: &'a SeatHand| PlayerView {
        connection_id: seat_id(s.seat).into(),
        id: (&*s.player_id).into(),
        nickname: display_name(s).into(),
        is_bot: s.is_bot,
        avatar: None,
    };
    let find = |seat: Seat| seats.iter().find(|s| s.seat == seat).map(|s| view(s));
    let name = |seat: Option<Seat>| {
        let seat = seat.unwrap_or_default();
        seats.iter().find(|s| s.seat == seat).map_or_else(|| format!("Seat {seat}"), |s| display_name(s))
    };
    let phase = ev.phase.as_deref().and_then(Phase::parse).unwrap_or(Phase::Start);
    let current = oracle.turn_queue_seats.iter().copied().find_map(find).or_else(|| seats.first().map(|s| view(s)));
    let leader = oracle.table_seats.first().or(oracle.turn_queue_seats.first()).copied();

    let actor = || name(ev.actor.as_ref().map(|a| a.seat));
    let action = ev.action.clone().unwrap_or_default();
    let card = || action.card.map_or("", |c| c.name());
    let caption = match (&*ev.event_type, &*action.kind) {
        ("decision", "Bid") => format!("{} bids {}", actor(), action.bid.unwrap_or_default()),
        ("decision", "Pass") => format!("{} passes", actor()),
        ("decision", "GiveCard") => format!("{} gives {} to {}", actor(), card(), name(action.target_seat)),
        ("decision", "PlayCard") => format!("{} plays {}", actor(), card()),
        ("trick_end", _) if ev.trick.is_some() => {
            let trick = ev.trick.as_ref().expect("checked");
            format!("{} takes the trick (+{})", name(Some(trick.winner_seat)), trick.points)
        }
        ("round_end", _) => "Round over".into(),
        ("game_end", _) => "Game over".into(),
        ("game_start", _) => "Game start".into(),
        ("round_start", _) => format!("Round {} start", ev.round_idx + 1),
        (other, _) => other.into(),
    };

    Frame {
        ts: ev.ts,
        event_type: &ev.event_type,
        round_idx: ev.round_idx,
        step_idx: ev.step_idx,
        caption,
        leader_connection_id: seat_id(leader.or(seats.first().map(|s| s.seat)).unwrap_or(0)),
        spectator: SpectatorContext {
            game_ctx: GameContext {
                current_player: current.unwrap_or(PlayerView {
                    connection_id: seat_id(0).into(),
                    id: "".into(),
                    nickname: "Seat 0".into(),
                    is_bot: false,
                    avatar: None,
                }),
                game_phase: phase as u8,
                cards_on_table: &oracle.cards_on_table,
                trump_suit: trump_code(oracle.trump.as_deref().and_then(Suit::parse)),
                current_bet: oracle.current_bet,
                game_mode: mode_of(&ev.game_mode) as u8,
                disconnected_players: Vec::new(),
                passed_players: oracle.passed_seats.iter().copied().filter_map(find).collect(),
                take_winner: match (&ev.trick, phase) {
                    (Some(trick), Phase::ShowTable) => find(trick.winner_seat),
                    _ => None,
                },
                game_id: "",
                is_public: false,
            },
            players: seats
                .iter()
                .map(|s| SpectatorPlayer {
                    player: view(s),
                    hand: &s.hand,
                    hand_count: s.hand.len(),
                    team: s.team.map(|t| t.0),
                    score: vec![s.team.and_then(|t| oracle.team_total_scores.get(t)).unwrap_or(0)],
                })
                .collect(),
            remaining_deck: Some(&oracle.musik[..]).filter(|musik| !musik.is_empty()),
            team_round_scores: oracle.team_round_points,
        },
        score_history,
    }
}
