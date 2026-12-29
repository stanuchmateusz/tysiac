//! Headless games: training data from rollout search, and model-versus-heuristic matches.

use std::sync::Arc;

use crate::action::Action;
use crate::bot::{self, Policy};
use crate::card::GameMode;
use crate::game::{Core, Game, Phase, Player, RuleError, Seat, Settings};
use crate::telemetry::TrajectoryLogger;

const MAX_STEPS: usize = 20_000;
const UNFINISHED_PENALTY: f64 = -1000.0;

pub struct Search {
    /// Hidden-card samples per candidate. 0 plays the heuristic itself.
    pub samples: usize,
    /// Legal actions scored at each decision. The heuristic's move is always one of them.
    pub candidates: usize,
    /// Points an alternative must beat the heuristic by.
    pub margin: f64,
    pub phases: Vec<Phase>,
    /// Finishes hypothetical rounds. None uses the heuristic. Never searches again.
    pub playout: Option<Arc<Policy>>,
}

impl Default for Search {
    fn default() -> Self {
        let phases = vec![Phase::Auction, Phase::IncreaseBet, Phase::CardDistribution, Phase::Playing];
        Search { samples: 4, candidates: 6, margin: 10.0, phases, playout: None }
    }
}

pub fn new_game(
    mode: GameMode,
    players: usize,
    code: String,
    seed: u64,
    logger: Option<Arc<TrajectoryLogger>>,
) -> Result<Game, RuleError> {
    let bots = (0..players).map(|i| Player::bot(format!("bot{i}"))).collect();
    let settings = Settings { mode, allow_raise: true, unlimited_win: false };
    let mut game = Game::new(code, bots, settings, false, logger)?;
    game.seed(seed);
    Ok(game)
}

/// Finishes the current round and returns the score change of `actor`'s team.
fn play_out(mut core: Core, actor: Seat, policy: Option<&Policy>, rng: &mut fastrand::Rng) -> Option<f64> {
    for _ in 0..500 {
        if core.phase == Phase::ShowTable {
            if core.collect_take().ok()?.round_over {
                core.score_round();
                return Some(core.round_delta(core.team_of(actor)) as f64);
            }
            continue;
        }
        let seat = core.current();
        let action = bot::decide(&core, seat, policy, rng)?;
        core.apply(seat, action).ok()?;
    }
    None
}

/// The action with the best average score after finishing the round. Hidden cards are redealt from
/// the actor's point of view, so the label does not peek.
pub fn search(core: &Core, seat: Seat, options: &Search, rng: &mut fastrand::Rng) -> Option<Action> {
    let mut legal = core.legal_actions(seat);
    let heuristic = bot::suggest(core, seat, rng).filter(|a| legal.contains(a));
    if legal.len() <= 1 || options.samples == 0 {
        return heuristic.or(legal.first().copied());
    }
    if legal.len() > options.candidates {
        rng.shuffle(&mut legal);
        // Stable: the heuristic first, then passing, then the shuffled rest.
        legal.sort_by_key(|a| (Some(*a) != heuristic, *a != Action::Pass));
        legal.truncate(options.candidates.max(1));
    }

    let mut score = |action: Action| -> f64 {
        let total: f64 = (0..options.samples)
            .map(|_| {
                let mut world = core.clone();
                world.shuffle_hidden(seat, rng);
                world
                    .apply(seat, action)
                    .ok()
                    .and_then(|()| play_out(world, seat, options.playout.as_deref(), rng))
                    .unwrap_or(UNFINISHED_PENALTY)
            })
            .sum();
        total / options.samples as f64
    };

    let mut best = (legal[0], score(legal[0]));
    let baseline = (Some(best.0) == heuristic).then_some(best.1);
    for action in &legal[1..] {
        let value = score(*action);
        if value > best.1 {
            best = (*action, value);
        }
    }
    match (heuristic, baseline) {
        (Some(own), Some(value)) if best.1 <= value + options.margin => Some(own),
        _ => Some(best.0),
    }
}

/// Plays a whole game, logging each decision with its source when the game has a logger.
pub fn play_search_game(game: &mut Game, options: &Search, rng: &mut fastrand::Rng) -> Result<(), RuleError> {
    game.start()?;
    for _ in 0..MAX_STEPS {
        match game.phase() {
            Phase::GameOver => return Ok(()),
            Phase::ShowTable => {
                game.complete_take()?;
            }
            phase => {
                let seat = game.core.current();
                let searched = (options.samples > 0 && options.phases.contains(&phase))
                    .then(|| search(&game.core, seat, options, rng))
                    .flatten();
                match searched {
                    Some(action) => {
                        game.log_source = Some("search");
                        game.act(seat, action)?;
                    }
                    None => {
                        game.log_source = Some("heuristic");
                        bot::take_turn(game, options.playout.as_deref(), rng)?;
                    }
                }
            }
        }
    }
    Err(RuleError::new("Step limit reached before the game ended"))
}

#[derive(Default, Debug)]
pub struct EvalStats {
    pub games: usize,
    pub model_wins: usize,
    pub heuristic_wins: usize,
    pub draws: usize,
    pub failed: usize,
    pub model_score: i64,
    pub heuristic_score: i64,
}

/// Plays the model against the heuristic. The model changes sides every game.
pub fn evaluate(games: usize, model: &Policy, mode: GameMode, players: usize, seed: u64) -> EvalStats {
    let mut stats = EvalStats { games, ..Default::default() };
    for i in 0..games {
        let seed = seed.wrapping_add(i as u64 * 997);
        match evaluate_one(i, model, mode, players, seed) {
            Ok((own, others)) => {
                let best_other = others.iter().max().copied().unwrap_or(0);
                stats.model_score += own as i64;
                stats.heuristic_score += others.iter().sum::<i32>() as i64 / others.len().max(1) as i64;
                match own.cmp(&best_other) {
                    std::cmp::Ordering::Greater => stats.model_wins += 1,
                    std::cmp::Ordering::Less => stats.heuristic_wins += 1,
                    std::cmp::Ordering::Equal => stats.draws += 1,
                }
            }
            Err(_) => stats.failed += 1,
        }
    }
    stats
}

fn evaluate_one(
    index: usize,
    model: &Policy,
    mode: GameMode,
    players: usize,
    seed: u64,
) -> Result<(i32, Vec<i32>), RuleError> {
    let mut game = new_game(mode, players, format!("eval-{index}"), seed, None)?;
    let mut rng = fastrand::Rng::with_seed(seed ^ 0x5eed);
    let model_team = crate::game::Team((index % game.core.team_count()) as u8);
    game.start()?;
    for _ in 0..MAX_STEPS {
        match game.phase() {
            Phase::GameOver => {
                let core = &game.core;
                let others = core.teams().filter(|t| *t != model_team).map(|t| core.total(t)).collect();
                return Ok((core.total(model_team), others));
            }
            Phase::ShowTable => {
                game.complete_take()?;
            }
            _ => {
                let own = game.core.team_of(game.core.current()) == model_team;
                bot::take_turn(&mut game, own.then_some(model), &mut rng)?;
            }
        }
    }
    Err(RuleError::new("Step limit reached before the game ended"))
}
