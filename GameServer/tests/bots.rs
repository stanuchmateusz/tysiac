//! The Rust encoder and network must agree with `ml/tysiac_ml`, which writes the fixture.

use serde::Deserialize;
use serde_json::value::RawValue;
use tysiac::action::Action;
use tysiac::bot::{Model, Observation, Policy, action_index, encode};
use tysiac::card::GameMode;
use tysiac::selfplay::{evaluate, new_game, play_search_game, Search};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Fixture<'a> {
    #[serde(borrow)]
    model: &'a RawValue,
    cases: Vec<Case>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Case {
    observation: Observation,
    features: Vec<f32>,
    legal_indices: Vec<usize>,
    logits: Vec<f32>,
    best_action: String,
}

const FIXTURE: &str = include_str!("../../ml/fixtures/bot_parity.json");

fn legal_actions() -> Vec<Vec<Action>> {
    let raw: serde_json::Value = serde_json::from_str(FIXTURE).unwrap();
    let actions = |case: &serde_json::Value| {
        let list = case["observation"]["legalActions"].as_array().unwrap();
        list.iter().map(|a| Action::parse(a.as_str().unwrap()).unwrap()).collect()
    };
    raw["cases"].as_array().unwrap().iter().map(actions).collect()
}

#[test]
fn matches_python() {
    let fixture: Fixture = serde_json::from_str(FIXTURE).unwrap();
    let model = Model::from_json(fixture.model.get().as_bytes()).unwrap();
    assert!(!fixture.cases.is_empty());

    for (i, (case, legal)) in fixture.cases.iter().zip(legal_actions()).enumerate() {
        let obs = &case.observation;
        let features = encode(obs);
        assert_eq!(features.len(), case.features.len());
        for (at, (ours, theirs)) in features.iter().zip(&case.features).enumerate() {
            assert!((ours - theirs).abs() < 1e-5, "case {i} feature {at}: {ours} != {theirs}");
        }

        let index = |a: &Action| action_index(*a, obs.seat, obs.num_seats);
        let mut indices: Vec<usize> = legal.iter().filter_map(index).collect();
        indices.sort();
        indices.dedup();
        assert_eq!(indices, case.legal_indices, "case {i}");

        let logits = model.forward(features);
        for (at, (ours, theirs)) in logits.iter().zip(&case.logits).enumerate() {
            assert!((ours - theirs).abs() < 1e-3, "case {i} logit {at}: {ours} != {theirs}");
        }
        let score = |a: &Action| logits[index(a).unwrap()];
        let best = legal.iter().rev().max_by(|a, b| score(a).total_cmp(&score(b))).unwrap();
        assert_eq!(best.to_string(), case.best_action, "case {i}");
    }
}

#[test]
fn network_bots_finish_games_in_every_mode() {
    let fixture: Fixture = serde_json::from_str(FIXTURE).unwrap();
    let policy = Policy::shared(Model::from_json(fixture.model.get().as_bytes()).unwrap());
    for (mode, players) in [(GameMode::Siadany, 4), (GameMode::Standard, 3), (GameMode::Standard, 2)] {
        let stats = evaluate(4, &policy, mode, players, 5);
        assert_eq!(stats.failed, 0, "{mode:?} {players}");
        assert_eq!(stats.model_wins + stats.heuristic_wins + stats.draws, 4);
    }
}

#[test]
fn heuristic_and_search_finish_games() {
    let mut rng = fastrand::Rng::with_seed(4);
    for (mode, players, samples) in [(GameMode::Siadany, 4, 0), (GameMode::Standard, 3, 0), (GameMode::Siadany, 4, 1)] {
        let mut game = new_game(mode, players, "sim".into(), 7, None).unwrap();
        let options = Search { samples, candidates: 3, ..Default::default() };
        play_search_game(&mut game, &options, &mut rng).unwrap();
        assert!(!game.core.winners().is_empty());
    }
}
