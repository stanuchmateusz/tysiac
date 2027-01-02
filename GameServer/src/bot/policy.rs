use std::path::Path;

use super::encoding::{Observation, action_index, encode};
use super::model::Model;
use crate::action::Action;
use crate::card::GameMode;
use crate::config::Config;
use crate::game::{Core, Phase, Seat};

/// Picks bot moves with trained networks, one per game mode.
pub struct Policy {
    siadany: Option<Model>,
    standard: Option<Model>,
    /// One file for both modes, from deployments older than per-mode training.
    shared: Option<Model>,
    phases: Vec<Phase>,
}

pub const ALL_PHASES: [Phase; 4] = [Phase::Auction, Phase::IncreaseBet, Phase::CardDistribution, Phase::Playing];

pub fn parse_phases(raw: Option<&str>) -> anyhow::Result<Vec<Phase>> {
    let named: Vec<&str> = raw.unwrap_or("").split(',').map(str::trim).filter(|p| !p.is_empty()).collect();
    if named.is_empty() {
        return Ok(ALL_PHASES.to_vec());
    }
    named.into_iter().map(|p| Phase::parse(p).ok_or_else(|| anyhow::anyhow!("unknown phase '{p}'"))).collect()
}

fn try_load(path: Option<&str>, label: &str) -> Option<Model> {
    let path = path?;
    match Model::load(Path::new(path)) {
        Ok(model) => {
            tracing::info!(label, path, created = model.created_at, "Neural bot loaded");
            Some(model)
        }
        Err(error) => {
            tracing::error!(label, path, %error, "Failed to load neural bot");
            None
        }
    }
}

impl Policy {
    /// None when neural bots are off or no model could be loaded.
    pub fn from_config(config: &Config) -> anyhow::Result<Option<Policy>> {
        if !config.flag("AI_MODEL_ENABLED") {
            tracing::info!("Neural bot disabled (set AI_MODEL_ENABLED=true to use a trained model)");
            return Ok(None);
        }
        let phases = parse_phases(config.get("AI_MODEL_PHASES"))?;
        let siadany = try_load(config.get("AI_MODEL_PATH_SIADANY"), "Siadany");
        let standard = try_load(config.get("AI_MODEL_PATH_STANDARD"), "Standard");
        // The shared file never fills in for a missing mode: a Siadany network plays Standard badly.
        let shared = match (&siadany, &standard) {
            (None, None) => try_load(config.get("AI_MODEL_PATH"), "shared"),
            _ => None,
        };
        if siadany.is_none() && standard.is_none() && shared.is_none() {
            tracing::error!("Neural bot enabled but no model file could be loaded; using heuristic bots");
            return Ok(None);
        }
        Ok(Some(Policy { siadany, standard, shared, phases }))
    }

    pub fn shared(model: Model) -> Policy {
        Policy { siadany: None, standard: None, shared: Some(model), phases: ALL_PHASES.to_vec() }
    }

    fn model_for(&self, mode: GameMode) -> Option<&Model> {
        let own = match mode {
            GameMode::Siadany => &self.siadany,
            GameMode::Standard => &self.standard,
        };
        own.as_ref().or(self.shared.as_ref())
    }

    /// The best scoring legal action, or None when this phase or mode is not covered.
    pub fn choose(&self, core: &Core, seat: Seat) -> Option<Action> {
        self.choose_with_scores(core, seat, |_, _| {})
    }

    pub(crate) fn choose_with_scores(
        &self, core: &Core, seat: Seat, mut record: impl FnMut(Action, f32),
    ) -> Option<Action> {
        if !self.phases.contains(&core.phase) {
            return None;
        }
        let model = self.model_for(core.settings.mode)?;
        let scores = model.forward(encode(&Observation::of(core, seat)));
        let mut best = None;
        let mut top = f32::NEG_INFINITY;
        for action in core.legal_actions(seat) {
            if let Some(index) = action_index(action, seat, core.seats) {
                record(action, scores[index]);
                if scores[index] > top {
                    top = scores[index];
                    best = Some(action);
                }
            }
        }
        best
    }
}
