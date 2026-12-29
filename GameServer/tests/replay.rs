use std::io::Write;
use std::sync::Arc;

use serde_json::{Value, json};
use tysiac::card::GameMode;
use tysiac::replay::ReplayReader;
use tysiac::selfplay::{Search, new_game, play_search_game};
use tysiac::telemetry::TrajectoryLogger;

struct TempDir(std::path::PathBuf);

impl TempDir {
    fn new() -> TempDir {
        let dir = std::env::temp_dir().join(format!("tysiac-replay-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        TempDir(dir)
    }

    fn append(&self, file: &str, events: &[Value]) {
        let mut out = std::fs::OpenOptions::new().create(true).append(true).open(self.0.join(file)).unwrap();
        for event in events {
            writeln!(out, "{event}").unwrap();
        }
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn event(kind: &str, ts: &str, phase: &str, extra: Value) -> Value {
    let seat = |i: u8, name: Option<&str>, hand: &[&str]| {
        json!({"seat": i, "playerId": format!("p{i}"), "nickname": name, "team": if i.is_multiple_of(2) { "Team1" } else { "Team2" },
               "isBot": i == 3, "hand": hand})
    };
    let mut event = json!({
        "schemaVersion": 1, "eventType": kind, "ts": ts, "gameId": "abc123", "roomCode": "ABCD",
        "roundIdx": 0, "stepIdx": 0, "gameMode": "Siadany", "allowRaise": false, "unlimitedWin": false, "phase": phase,
        "oracle": {
            "seats": [seat(0, Some("Ada"), &["AS"]), seat(1, None, &[]), seat(2, Some("Celina"), &[]), seat(3, None, &[])],
            "cardsOnTable": [], "tableSeats": [], "currentBet": 120, "passedSeats": [1], "turnQueueSeats": [0, 1, 2, 3],
            "musik": [], "teamRoundPoints": {"Team1": 5, "Team2": 0}, "teamTotalScores": {"Team1": 40, "Team2": 0}, "melds": []
        }
    });
    merge(&mut event, extra);
    event
}

fn merge(into: &mut Value, from: Value) {
    match (into, from) {
        (Value::Object(into), Value::Object(from)) => {
            for (key, value) in from {
                merge(into.entry(key).or_insert(Value::Null), value);
            }
        }
        (into, from) => *into = from,
    }
}

fn replay(reader: &ReplayReader, id: &str) -> Value {
    serde_json::from_str(reader.replay(id).unwrap().json.get()).unwrap()
}

#[test]
fn an_empty_directory_lists_nothing() {
    let dir = TempDir::new();
    let list = ReplayReader::new(&dir.0, false).list();
    assert!(!list.logging_enabled && list.games.is_empty());
    assert!(ReplayReader::new(dir.0.join("missing"), true).list().games.is_empty());
}

#[test]
fn a_game_is_followed_across_files_and_while_it_grows() {
    let dir = TempDir::new();
    let reader = ReplayReader::new(&dir.0, true);
    dir.append("2026-10-01.jsonl", &[event("game_start", "2026-10-01T23:59:00.1234567+00:00", "Auction", json!({}))]);
    assert!(!reader.list().games[0].finished);
    assert!(!reader.replay("abc123").unwrap().finished);

    dir.append(
        "2026-10-02.jsonl",
        &[
            event("decision", "2026-10-02T00:00:01+00:00", "Playing", json!({
                "actor": {"playerId": "p2", "seat": 2, "isBot": false}, "action": {"type": "PlayCard", "card": "AH"},
                "oracle": {"cardsOnTable": ["KH"], "tableSeats": [0], "turnQueueSeats": [2, 3], "trump": "Hearts"}
            })),
            json!({"nonsense": true}),
            event("trick_end", "2026-10-02T00:00:02+00:00", "ShowTable", json!({
                "trick": {"winnerSeat": 2, "winnerPlayerId": "p2", "points": 15, "cards": ["KH", "AH"]}
            })),
            event("round_end", "2026-10-02T00:00:03+00:00", "Auction", json!({
                "round": {"teamScoreAfter": {"Team1": 120, "Team2": 0}}
            })),
            event("round_end", "2026-10-02T00:00:04+00:00", "GameOver", json!({
                "round": {"teamScoreAfter": {"Team1": 1000, "Team2": 60}}
            })),
            event("game_end", "2026-10-02T00:01:00+00:00", "GameOver", json!({
                "game": {"finalScores": {"Team1": 1000, "Team2": 60}, "winningTeams": ["Team1"]}
            })),
        ],
    );
    let list = serde_json::to_value(reader.list()).unwrap();
    assert_eq!(list["games"].as_array().unwrap().len(), 1);
    let game = &list["games"][0];
    assert_eq!((&game["finished"], &game["roomCode"], &game["gameMode"]), (&json!(true), &json!("ABCD"), &json!(0)));
    assert_eq!(game["winningTeams"], json!(["Team1"]));
    let names: Vec<_> = game["players"].as_array().unwrap().iter().map(|p| p["nickname"].clone()).collect();
    assert_eq!(names, ["Ada", "Seat 1", "Celina", "Bot"]);

    assert!(reader.replay("abc123").unwrap().finished);
    assert!(reader.replay("other").is_none());
    let replay = replay(&reader, "abc123");
    let captions: Vec<_> = replay["frames"].as_array().unwrap().iter().map(|f| f["caption"].clone()).collect();
    let expected =
        ["Game start", "Celina plays AH", "Celina takes the trick (+15)", "Round over", "Round over", "Game over"];
    assert_eq!(captions, expected);
    let play = &replay["frames"][1];
    assert_eq!(play["leaderConnectionId"], "seat-0");
    let ctx = &play["spectator"]["gameCtx"];
    assert_eq!(ctx["currentPlayer"]["connectionId"], "seat-2");
    assert_eq!((&ctx["gamePhase"], &ctx["trumpSuit"]), (&json!(3), &json!(3)));
    assert_eq!(ctx["cardsOnTable"][0]["shortName"], "KH");
    assert_eq!(play["spectator"]["players"][0]["hand"][0]["shortName"], "AS");
    assert_eq!(play["spectator"]["remainingDeck"], Value::Null);
    assert_eq!(replay["frames"][2]["spectator"]["gameCtx"]["takeWinner"]["connectionId"], "seat-2");
    assert_eq!(replay["frames"][0]["scoreHistory"], json!({}));
    assert_eq!(replay["frames"][4]["scoreHistory"], json!({"Team1": [120, 1000], "Team2": [0, 60]}));
}

#[test]
fn a_logged_game_can_be_replayed() {
    let dir = TempDir::new();
    let logger = Arc::new(TrajectoryLogger::new(&dir.0, true).unwrap());
    let mut game = new_game(GameMode::Standard, 3, "sim".into(), 3, Some(logger.clone())).unwrap();
    let mut rng = fastrand::Rng::with_seed(3);
    play_search_game(&mut game, &Search { samples: 0, ..Default::default() }, &mut rng).unwrap();
    logger.flush();
    let reader = ReplayReader::new(&dir.0, true);
    assert!(reader.replay(&game.game_id).unwrap().finished);
    let frames = replay(&reader, &game.game_id)["frames"].as_array().unwrap().len();
    assert!(frames > game.step_idx as usize);
}
