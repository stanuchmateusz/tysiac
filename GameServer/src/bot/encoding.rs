//! Observation -> feature vector, action -> output index.
//! Must stay equivalent to `ml/tysiac_ml/encoding.py`; `tests/bots.rs` checks both against a shared fixture.

use serde::Deserialize;

use crate::action::Action;
use crate::card::{Card, DECK_SIZE, GameMode, Rank, Suit, short};
use crate::game::{Core, PerTeam, Phase, Seat, Team};
use crate::telemetry::Meld;

pub const FEATURE_VERSION: i64 = 1;
pub const FEATURE_SIZE: usize = 373;

const MAX_SEATS: usize = 4;
const GIVE_OFFSET: usize = DECK_SIZE;
const BID_OFFSET: usize = GIVE_OFFSET + DECK_SIZE * MAX_SEATS;
const MIN_BID: i32 = 100;
const MAX_BID: i32 = 400;
pub const ACTION_SIZE: usize = BID_OFFSET + 1 + ((MAX_BID - MIN_BID) / 10) as usize;

/// What a player may know when deciding: their own hand plus public information.
/// Same JSON shape as the observations `ml/tysiac_ml/logs.py` rebuilds from game logs.
#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Observation {
    pub phase: String,
    pub game_mode: String,
    pub num_seats: usize,
    pub seat: Seat,
    pub seat_teams: Vec<Option<Team>>,
    #[serde(with = "short::list")]
    pub hand: Vec<Card>,
    #[serde(with = "short::list")]
    pub cards_on_table: Vec<Card>,
    pub table_seats: Vec<Seat>,
    pub played_cards: Vec<PlayedCard>,
    pub given_cards: Vec<GivenCard>,
    pub trump: Option<Suit>,
    pub queued_trump: Option<Suit>,
    pub current_bet: i32,
    pub bid_winner_seat: Option<Seat>,
    pub passed_seats: Vec<Seat>,
    pub team_round_points: PerTeam<i32>,
    pub team_total_scores: PerTeam<i32>,
    pub melds: Vec<Meld>,
}

#[derive(Deserialize, Debug, Clone)]
pub struct PlayedCard {
    pub seat: Seat,
    #[serde(with = "short")]
    pub card: Card,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GivenCard {
    #[serde(with = "short")]
    pub card: Card,
    pub target_seat: Seat,
}

impl Observation {
    pub fn of(core: &Core, seat: Seat) -> Observation {
        let round = &core.round;
        Observation {
            phase: core.phase.name().into(),
            game_mode: core.settings.mode.name().into(),
            num_seats: core.seats,
            seat,
            seat_teams: (0..core.seats as Seat).map(|s| Some(core.team_of(s))).collect(),
            hand: core.hands[seat as usize].to_vec(),
            cards_on_table: round.table.to_vec(),
            table_seats: round.lead.iter().take(round.table.len()).copied().collect(),
            played_cards: round
                .played
                .iter()
                .filter(|(_, card)| !round.table.contains(card))
                .map(|&(seat, card)| PlayedCard { seat, card })
                .collect(),
            given_cards: round
                .given
                .iter()
                .filter(|(from, ..)| *from == seat)
                .map(|&(_, target_seat, card)| GivenCard { card, target_seat })
                .collect(),
            trump: round.trump,
            queued_trump: round.queued_trump,
            current_bet: round.bet,
            bid_winner_seat: Some(round.bid_winner),
            passed_seats: round.passed.to_vec(),
            team_round_points: PerTeam::from_fn(core.team_count(), |t| round.points[t.0 as usize]),
            team_total_scores: PerTeam::from_fn(core.team_count(), |t| core.total(t)),
            melds: round
                .melds
                .iter()
                .map(|(suit, team)| Meld { suit: suit.name().into(), team: team.name().into() })
                .collect(),
        }
    }

    fn relative(&self, seat: Seat) -> usize {
        (seat as usize + self.num_seats - self.seat as usize) % self.num_seats
    }
}

pub fn action_index(action: Action, seat: Seat, seats: usize) -> Option<usize> {
    match action {
        Action::Play(card) => Some(card.index()),
        Action::Give(card, to) => {
            let relative = (to as usize + seats - seat as usize) % seats;
            Some(GIVE_OFFSET + card.index() * MAX_SEATS + relative)
        }
        Action::Pass => Some(BID_OFFSET),
        Action::Bid(bid) => {
            (bid > MIN_BID && bid <= MAX_BID && bid % 10 == 0).then(|| BID_OFFSET + ((bid - MIN_BID) / 10) as usize)
        }
    }
}

struct Writer {
    features: Vec<f32>,
    at: usize,
}

impl Writer {
    /// Reserves `size` features and sets the given positions to 1.
    fn hot(&mut self, size: usize, set: impl IntoIterator<Item = usize>) {
        for i in set {
            self.features[self.at + i] = 1.0;
        }
        self.at += size;
    }

    fn push(&mut self, value: f64) {
        self.features[self.at] = value as f32;
        self.at += 1;
    }
}

pub fn encode(obs: &Observation) -> Vec<f32> {
    const PHASES: [Phase; 4] = [Phase::Auction, Phase::IncreaseBet, Phase::CardDistribution, Phase::Playing];
    const MODES: [GameMode; 2] = [GameMode::Siadany, GameMode::Standard];
    const BY_SEAT: usize = MAX_SEATS * DECK_SIZE;

    let mut out = Writer { features: vec![0.0; FEATURE_SIZE], at: 0 };
    let at = |seat: Seat, card: Card| obs.relative(seat) * DECK_SIZE + card.index();
    let team = obs.seat_teams[obs.seat as usize];

    out.hot(PHASES.len(), PHASES.iter().position(|p| p.name() == obs.phase));
    out.hot(MODES.len(), MODES.iter().position(|m| m.name() == obs.game_mode));
    out.hot(3, [2, 3, 4].iter().position(|n| *n == obs.num_seats));
    out.hot(DECK_SIZE, obs.hand.iter().map(|c| c.index()));
    out.hot(BY_SEAT, obs.table_seats.iter().zip(&obs.cards_on_table).map(|(s, c)| at(*s, *c)));
    out.hot(4, obs.cards_on_table.first().map(|c| c.suit() as usize));
    out.hot(BY_SEAT, obs.played_cards.iter().map(|p| at(p.seat, p.card)));
    out.hot(BY_SEAT, obs.given_cards.iter().map(|g| at(g.target_seat, g.card)));
    for suit in [obs.trump, obs.queued_trump] {
        out.hot(5, [suit.map_or(4, |s| s as usize)]);
    }
    for mine in [true, false] {
        let melds = obs.melds.iter().filter(|m| (team.map(Team::name) == Some(&*m.team)) == mine);
        out.hot(4, melds.filter_map(|m| Suit::parse(&m.suit)).map(|s| s as usize));
    }
    let partners = (0..obs.num_seats as Seat).filter(|s| *s != obs.seat && obs.seat_teams[*s as usize] == team);
    out.hot(MAX_SEATS, partners.map(|s| obs.relative(s)));
    out.hot(MAX_SEATS, obs.passed_seats.iter().map(|s| obs.relative(*s)));
    out.hot(MAX_SEATS + 1, [obs.bid_winner_seat.map_or(MAX_SEATS, |s| obs.relative(s))]);

    let mine = |points: &PerTeam<i32>| team.and_then(|t| points.get(t)).unwrap_or(0) as f64;
    let rivals =
        |points: PerTeam<i32>| points.iter().filter(|(t, _)| Some(*t) != team).map(|(_, v)| v).collect::<Vec<_>>();
    let bet = obs.current_bet as f64;
    out.push(bet / MAX_BID as f64);
    out.push((bet - MIN_BID as f64) / (MAX_BID - MIN_BID) as f64);
    out.push(mine(&obs.team_round_points) / 120.0);
    out.push(rivals(obs.team_round_points).iter().sum::<i32>() as f64 / 120.0);
    out.push(mine(&obs.team_total_scores) / 1000.0);
    out.push(rivals(obs.team_total_scores).iter().max().copied().unwrap_or(0) as f64 / 1000.0);
    out.push(obs.hand.len() as f64 / 12.0);
    out.push(obs.played_cards.len() as f64 / DECK_SIZE as f64);
    out.push(obs.hand.iter().map(|c| c.points()).sum::<i32>() as f64 / 120.0);

    let has = |rank, suit| obs.hand.contains(&Card::new(rank, suit));
    out.hot(4, Suit::ALL.into_iter().filter(|s| has(Rank::Queen, *s) && has(Rank::King, *s)).map(|s| s as usize));
    for suit in Suit::ALL {
        out.push(obs.hand.iter().filter(|c| c.suit() == suit).count() as f64 / 6.0);
    }

    assert_eq!(out.at, FEATURE_SIZE, "feature layout");
    out.features
}
