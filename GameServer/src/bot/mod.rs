//! Computer players: a hand-written heuristic and an optional trained network.

mod encoding;
mod heuristic;
mod model;
mod policy;

pub use encoding::{ACTION_SIZE, FEATURE_SIZE, Observation, action_index, encode};
pub use heuristic::{choose_card, suggest};
pub use model::Model;
pub use policy::{Policy, parse_phases};

use crate::game::{Core, Game, RuleError, Seat};
use crate::action::Action;

/// What the bot at `seat` does now: the network's choice when it covers this phase, else the heuristic's.
pub fn decide(core: &Core, seat: Seat, policy: Option<&Policy>, rng: &mut fastrand::Rng) -> Option<Action> {
    policy.and_then(|p| p.choose(core, seat)).or_else(|| suggest(core, seat, rng))
}

/// Plays the current seat's turn.
pub fn take_turn(game: &mut Game, policy: Option<&Policy>, rng: &mut fastrand::Rng) -> Result<(), RuleError> {
    let seat = game.core.current();
    let action = decide(&game.core, seat, policy, rng)
        .ok_or_else(|| RuleError::new(format!("Nothing to do in {}", game.phase().name())))?;
    game.act(seat, action)
}
