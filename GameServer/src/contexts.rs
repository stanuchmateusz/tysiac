//! JSON shapes sent to clients. Enums are numbers, cards are objects, dictionaries use team names.

use std::borrow::Cow;

use serde::Serialize;

use crate::card::{Card, Suit};
use crate::game::{Game, PerTeam, Phase, Player, Seat, Team};

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PlayerView<'a> {
    pub connection_id: Cow<'a, str>,
    pub id: Cow<'a, str>,
    pub nickname: Cow<'a, str>,
    pub is_bot: bool,
    pub avatar: Option<&'a str>,
}

impl<'a> From<&'a Player> for PlayerView<'a> {
    fn from(player: &'a Player) -> Self {
        PlayerView {
            connection_id: Cow::Borrowed(&player.connection_id),
            id: Cow::Borrowed(&player.id),
            nickname: Cow::Borrowed(&player.nickname),
            is_bot: player.is_bot,
            avatar: player.avatar.as_deref(),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameContext<'a> {
    pub current_player: PlayerView<'a>,
    pub game_phase: u8,
    pub cards_on_table: &'a [Card],
    pub trump_suit: u8,
    pub current_bet: i32,
    pub game_mode: u8,
    pub disconnected_players: Vec<PlayerView<'a>>,
    pub passed_players: Vec<PlayerView<'a>>,
    pub take_winner: Option<PlayerView<'a>>,
    pub game_id: &'a str,
    pub is_public: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserContext<'a> {
    pub me: PlayerView<'a>,
    pub other_players: Vec<PlayerView<'a>>,
    pub other_players_cards: Vec<usize>,
    pub hand: &'a [Card],
    pub my_team: u8,
    /// Match totals, newest first.
    pub my_team_score: Vec<i32>,
    pub opponent_score: Vec<i32>,
    pub other_players_scores: Vec<Vec<i32>>,
    pub my_team_round_score: i32,
    pub opponent_round_score: i32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpectatorPlayer<'a> {
    pub player: PlayerView<'a>,
    pub hand: &'a [Card],
    pub hand_count: usize,
    pub team: Option<u8>,
    pub score: Vec<i32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpectatorContext<'a> {
    pub game_ctx: GameContext<'a>,
    pub players: Vec<SpectatorPlayer<'a>>,
    pub remaining_deck: Option<&'a [Card]>,
    pub team_round_scores: PerTeam<i32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePlayerSummary {
    pub nickname: String,
    pub is_bot: bool,
    pub team: Option<u8>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSummary {
    pub game_id: String,
    pub duration_seconds: Option<u64>,
    pub idle_seconds: u64,
    pub spectators: usize,
    pub code: String,
    pub game_mode: u8,
    pub game_phase: u8,
    pub player_count: usize,
    pub human_count: usize,
    pub disconnected_count: usize,
    pub players: Vec<GamePlayerSummary>,
}

pub fn trump_code(trump: Option<Suit>) -> u8 {
    trump.map_or(0, Suit::code)
}

fn newest_first(scores: &[i32]) -> Vec<i32> {
    scores.iter().rev().copied().collect()
}

impl Game {
    fn views(&self, seats: impl IntoIterator<Item = Seat>) -> Vec<PlayerView<'_>> {
        seats.into_iter().map(|s| self.player(s).into()).collect()
    }

    pub fn context(&self) -> GameContext<'_> {
        let core = &self.core;
        let winner = if core.phase == Phase::ShowTable { core.take_winner() } else { None };
        GameContext {
            current_player: self.player(core.current()).into(),
            game_phase: core.phase as u8,
            cards_on_table: &core.round.table,
            trump_suit: trump_code(core.round.trump),
            current_bet: core.round.bet,
            game_mode: core.settings.mode as u8,
            disconnected_players: self.views(self.away().iter().copied()),
            passed_players: self.views(core.round.passed.iter().copied()),
            take_winner: winner.map(|s| self.player(s).into()),
            game_id: &self.game_id,
            is_public: self.is_public,
        }
    }

    pub fn user_context(&self, seat: Seat) -> UserContext<'_> {
        let core = &self.core;
        let mine = core.team_of(seat);
        let scores = |team: Team| &core.scores[team.0 as usize];
        let rivals: Vec<Team> = core.teams().filter(|t| *t != mine).collect();
        let rounds = rivals.iter().map(|t| scores(*t).len()).max().unwrap_or(0);
        UserContext {
            me: self.player(seat).into(),
            other_players: self.views(core.others(seat)),
            other_players_cards: core.others(seat).map(|s| core.hands[s as usize].len()).collect(),
            hand: &core.hands[seat as usize],
            my_team: mine.0,
            my_team_score: newest_first(scores(mine)),
            opponent_score: (0..rounds)
                .map(|i| rivals.iter().filter_map(|t| scores(*t).iter().rev().nth(i)).sum())
                .collect(),
            other_players_scores: core.others(seat).map(|s| newest_first(scores(core.team_of(s)))).collect(),
            my_team_round_score: core.round.points[mine.0 as usize],
            opponent_round_score: rivals.iter().map(|t| core.round.points[t.0 as usize]).sum(),
        }
    }

    /// What a spectator sees. Only the admin view carries hands and the musik.
    pub fn spectator_context(&self, reveal: bool) -> SpectatorContext<'_> {
        let core = &self.core;
        SpectatorContext {
            game_ctx: self.context(),
            players: (0..self.players.len())
                .map(|i| {
                    let team = core.team_of(i as Seat);
                    SpectatorPlayer {
                        player: (&self.players[i]).into(),
                        hand: if reveal { &core.hands[i] } else { &[] },
                        hand_count: core.hands[i].len(),
                        team: Some(team.0),
                        score: newest_first(&core.scores[team.0 as usize]),
                    }
                })
                .collect(),
            remaining_deck: Some(&core.round.musik[..]).filter(|musik| reveal && !musik.is_empty()),
            team_round_scores: PerTeam::from_fn(core.team_count(), |t| core.round.points[t.0 as usize]),
        }
    }

    pub fn summary(&self) -> GameSummary {
        GameSummary {
            game_id: self.game_id.clone(),
            duration_seconds: self.started.and_then(|t| t.elapsed().ok()).map(|d| d.as_secs()),
            idle_seconds: self.last_activity.elapsed().unwrap_or_default().as_secs(),
            spectators: self.admin_spectators.len() + self.public_spectators.len(),
            code: self.code.clone(),
            game_mode: self.core.settings.mode as u8,
            game_phase: self.core.phase as u8,
            player_count: self.players.len(),
            human_count: self.players.iter().filter(|p| !p.is_bot).count(),
            disconnected_count: self.away().len(),
            players: self
                .players
                .iter()
                .enumerate()
                .map(|(i, p)| GamePlayerSummary {
                    nickname: p.nickname.clone(),
                    is_bot: p.is_bot,
                    team: Some(self.core.team_of(i as Seat).0),
                })
                .collect(),
        }
    }
}
