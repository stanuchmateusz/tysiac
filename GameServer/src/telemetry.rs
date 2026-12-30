//! JSONL trajectory log: every decision with the full table state. Read by `ml/` and by the replay viewer.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, SyncSender, sync_channel};

use chrono::{DateTime, FixedOffset, Utc};
use serde::{Deserialize, Serialize, Serializer};

use crate::action::Action;
use crate::card::{Card, short};
use crate::game::{Game, PerTeam, Seat, Team};

pub const SCHEMA_VERSION: i32 = 1;

pub fn serialize_ts<S: Serializer>(ts: &DateTime<FixedOffset>, s: S) -> Result<S::Ok, S::Error> {
    s.collect_str(&ts.format("%Y-%m-%dT%H:%M:%S%.6f%:z"))
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub schema_version: i32,
    pub event_type: String,
    #[serde(serialize_with = "serialize_ts")]
    pub ts: DateTime<FixedOffset>,
    pub game_id: String,
    pub room_code: String,
    pub round_idx: i32,
    pub step_idx: i32,
    #[serde(default)]
    pub game_mode: String,
    #[serde(default)]
    pub allow_raise: bool,
    #[serde(default)]
    pub unlimited_win: bool,
    /// Who made the decision: "search" (rollout teacher), "heuristic", or nothing for live games.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub phase: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actor: Option<Actor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<ActionRecord>,
    #[serde(default, skip_serializing_if = "Option::is_none", skip_deserializing)]
    pub legal_actions: Option<Vec<Action>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub oracle: Option<Oracle>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trick: Option<Trick>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub round: Option<RoundResult>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub game: Option<GameResult>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Actor {
    pub player_id: String,
    pub seat: Seat,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub team: Option<Team>,
    #[serde(default)]
    pub is_bot: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ActionRecord {
    /// Bid | Pass | GiveCard | PlayCard
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bid: Option<i32>,
    #[serde(default, skip_serializing_if = "Option::is_none", with = "short::opt")]
    pub card: Option<Card>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_seat: Option<Seat>,
}

impl From<Action> for ActionRecord {
    fn from(action: Action) -> Self {
        let (kind, bid, card, target_seat) = match action {
            Action::Pass => ("Pass", None, None, None),
            Action::Bid(bid) => ("Bid", Some(bid), None, None),
            Action::Give(card, seat) => ("GiveCard", None, Some(card), Some(seat)),
            Action::Play(card) => ("PlayCard", None, Some(card), None),
        };
        ActionRecord { kind: kind.into(), bid, card, target_seat }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SeatHand {
    pub seat: Seat,
    #[serde(default)]
    pub player_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub nickname: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub team: Option<Team>,
    #[serde(default)]
    pub is_bot: bool,
    #[serde(default, with = "short::list")]
    pub hand: Vec<Card>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase", default)]
#[derive(Default)]
pub struct Oracle {
    pub seats: Vec<SeatHand>,
    #[serde(with = "short::list")]
    pub cards_on_table: Vec<Card>,
    pub table_seats: Vec<Seat>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trump: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub queued_trump: Option<String>,
    pub current_bet: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bid_winner_seat: Option<Seat>,
    pub passed_seats: Vec<Seat>,
    pub turn_queue_seats: Vec<Seat>,
    #[serde(with = "short::list")]
    pub musik: Vec<Card>,
    pub team_round_points: PerTeam<i32>,
    pub team_total_scores: PerTeam<i32>,
    pub melds: Vec<Meld>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Meld {
    pub suit: String,
    pub team: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Trick {
    pub winner_seat: Seat,
    #[serde(default)]
    pub winner_player_id: String,
    pub points: i32,
    #[serde(default, with = "short::list")]
    pub cards: Vec<Card>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase", default)]
#[derive(Default)]
pub struct RoundResult {
    pub team_round_points: PerTeam<i32>,
    pub team_score_after: PerTeam<i32>,
    pub team_score_delta: PerTeam<i32>,
    pub bid: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bid_winner_seat: Option<Seat>,
    pub game_over: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GameResult {
    pub final_scores: PerTeam<i32>,
    pub winning_teams: Vec<Team>,
}

impl Event {
    pub fn of(game: &Game, event_type: &str) -> Event {
        let core = &game.core;
        let round = &core.round;
        Event {
            schema_version: SCHEMA_VERSION,
            event_type: event_type.into(),
            ts: Utc::now().fixed_offset(),
            game_id: game.game_id.clone(),
            room_code: game.code.clone(),
            round_idx: core.round_idx,
            step_idx: game.step_idx,
            game_mode: core.settings.mode.name().into(),
            allow_raise: core.settings.allow_raise,
            unlimited_win: core.settings.unlimited_win,
            source: game.log_source.map(Into::into),
            phase: Some(core.phase.name().into()),
            actor: None,
            action: None,
            legal_actions: None,
            oracle: Some(Oracle {
                seats: game
                    .players
                    .iter()
                    .enumerate()
                    .map(|(i, p)| SeatHand {
                        seat: i as Seat,
                        player_id: p.id.clone(),
                        nickname: Some(p.nickname.clone()),
                        team: Some(core.team_of(i as Seat)),
                        is_bot: p.is_bot,
                        hand: core.hands[i].to_vec(),
                    })
                    .collect(),
                cards_on_table: round.table.to_vec(),
                table_seats: round.lead.iter().take(round.table.len()).copied().collect(),
                trump: round.trump.map(|s| s.name().into()),
                queued_trump: round.queued_trump.map(|s| s.name().into()),
                current_bet: round.bet,
                bid_winner_seat: Some(round.bid_winner),
                passed_seats: round.passed.to_vec(),
                turn_queue_seats: round.queue.to_vec(),
                musik: round.musik.to_vec(),
                team_round_points: PerTeam::from_fn(core.team_count(), |t| round.points[t.0 as usize]),
                team_total_scores: PerTeam::from_fn(core.team_count(), |t| core.total(t)),
                melds: round
                    .melds
                    .iter()
                    .map(|(suit, team)| Meld { suit: suit.name().into(), team: team.name().into() })
                    .collect(),
            }),
            trick: None,
            round: None,
            game: None,
        }
    }
}

enum Message {
    Line(Vec<u8>),
    Flush(SyncSender<()>),
}

/// Appends events to `<dir>/yyyy-MM-dd.jsonl` from its own thread, so a game never waits for the disk.
pub struct TrajectoryLogger {
    dir: PathBuf,
    sender: Option<SyncSender<Message>>,
}

impl TrajectoryLogger {
    pub fn new(dir: impl Into<PathBuf>, enabled: bool) -> std::io::Result<Self> {
        let dir = dir.into();
        if !enabled {
            tracing::info!("Game trajectory logging disabled (set GAME_LOG_ENABLED=true to collect ML data)");
            return Ok(TrajectoryLogger { dir, sender: None });
        }
        std::fs::create_dir_all(&dir)?;
        tracing::info!(dir = %dir.display(), "Game trajectory logging enabled");
        let (sender, receiver) = sync_channel(16 * 1024);
        let target = dir.clone();
        std::thread::Builder::new().name("game-log".into()).spawn(move || write_lines(&target, receiver))?;
        Ok(TrajectoryLogger { dir, sender: Some(sender) })
    }

    pub fn enabled(&self) -> bool {
        self.sender.is_some()
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn append(&self, event: &Event) {
        let Some(sender) = &self.sender else { return };
        match serde_json::to_vec(event) {
            Ok(mut line) => {
                line.push(b'\n');
                let _ = sender.send(Message::Line(line));
            }
            Err(error) => tracing::warn!(%error, "Failed to serialize a game event"),
        }
    }

    /// Waits until everything appended so far is on disk.
    pub fn flush(&self) {
        if let Some(sender) = &self.sender {
            let (done, wait) = sync_channel(1);
            if sender.send(Message::Flush(done)).is_ok() {
                let _ = wait.recv();
            }
        }
    }
}

fn write_lines(dir: &Path, receiver: Receiver<Message>) {
    let mut current: Option<(String, std::io::BufWriter<std::fs::File>)> = None;
    while let Ok(first) = receiver.recv() {
        let mut waiting = Vec::new();
        let mut result = Ok(());
        for message in std::iter::once(first).chain(receiver.try_iter()) {
            match message {
                Message::Line(line) => {
                    if result.is_ok() {
                        result = write_line(dir, &mut current, &line);
                    }
                }
                Message::Flush(done) => {
                    waiting.push(done);
                    break;
                }
            }
        }
        if let Some((_, file)) = &mut current {
            result = result.and(file.flush());
        }
        if let Err(error) = result {
            tracing::warn!(%error, "Failed to write the game log");
            current = None;
        }
        for done in waiting {
            let _ = done.send(());
        }
    }
}

fn write_line(
    dir: &Path,
    current: &mut Option<(String, std::io::BufWriter<std::fs::File>)>,
    line: &[u8],
) -> std::io::Result<()> {
    let day = Utc::now().format("%Y-%m-%d").to_string();
    if current.as_ref().is_none_or(|(open, _)| *open != day) {
        if let Some((_, file)) = current {
            file.flush()?;
        }
        let file = std::fs::OpenOptions::new().create(true).append(true).open(dir.join(format!("{day}.jsonl")))?;
        *current = Some((day, std::io::BufWriter::with_capacity(256 * 1024, file)));
    }
    current.as_mut().expect("just opened").1.write_all(line)
}
