//! Game rules. [`Core`] is the whole rules state of one table with players reduced to seat numbers:
//! it owns no strings, clones cheaply and is what search and bots work on. [`Game`] adds the
//! people, the trajectory log and the rematch vote.

use std::borrow::Cow;
use std::sync::Arc;

use arrayvec::ArrayVec;
use serde::ser::SerializeMap;
use serde::{Deserialize, Deserializer, Serialize, Serializer};

use crate::action::Action;
use crate::card::{Card, GameMode, Hand, Suit, Trick, can_play, registers_meld};
use crate::telemetry::{self, TrajectoryLogger};

pub const WIN_POINTS: i32 = 1000;
pub const START_BID: i32 = 100;
pub const MAX_LISTED_BID: i32 = 400;
/// A side that did not win the auction stops collecting points here.
const SCORE_FREEZE: i32 = WIN_POINTS - WIN_POINTS / 10;

pub type Seat = u8;
pub type Seats = ArrayVec<Seat, 4>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RuleError(pub Cow<'static, str>);

impl RuleError {
    pub fn new(text: impl Into<Cow<'static, str>>) -> Self {
        RuleError(text.into())
    }
}

impl std::fmt::Display for RuleError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for RuleError {}

type Rule<T = ()> = Result<T, RuleError>;

fn err<T>(text: &'static str) -> Rule<T> {
    Err(RuleError::new(text))
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum Phase {
    Start = 0,
    Auction = 1,
    CardDistribution = 2,
    Playing = 3,
    GameOver = 4,
    ShowTable = 5,
    IncreaseBet = 6,
}

impl Phase {
    pub const ALL: [Phase; 7] = [
        Phase::Start,
        Phase::Auction,
        Phase::CardDistribution,
        Phase::Playing,
        Phase::GameOver,
        Phase::ShowTable,
        Phase::IncreaseBet,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Phase::Start => "Start",
            Phase::Auction => "Auction",
            Phase::CardDistribution => "CardDistribution",
            Phase::Playing => "Playing",
            Phase::GameOver => "GameOver",
            Phase::ShowTable => "ShowTable",
            Phase::IncreaseBet => "IncreaseBet",
        }
    }

    pub fn parse(raw: &str) -> Option<Phase> {
        Phase::ALL.into_iter().find(|p| p.name().eq_ignore_ascii_case(raw))
    }

    /// Phases in which the player at the head of the queue has to act.
    pub fn awaits_player(self) -> bool {
        matches!(self, Phase::Auction | Phase::IncreaseBet | Phase::CardDistribution | Phase::Playing)
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, PartialOrd, Ord, Default)]
pub struct Team(pub u8);

impl Team {
    pub fn name(self) -> &'static str {
        ["Team1", "Team2", "Team3", "Team4"][self.0 as usize]
    }

    /// Accepts the name ("Team2") and, like the logs of old versions, the number ("1").
    pub fn parse(raw: &str) -> Option<Team> {
        (0..4u8).map(Team).find(|t| t.name().eq_ignore_ascii_case(raw) || raw == t.0.to_string())
    }
}

impl Serialize for Team {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.name())
    }
}

impl<'de> Deserialize<'de> for Team {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let raw = Cow::<str>::deserialize(d)?;
        Team::parse(&raw).ok_or_else(|| serde::de::Error::custom("unknown team"))
    }
}

/// One value per team, `{"Team1": .., "Team2": ..}` in JSON.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct PerTeam<T: Copy> {
    values: [Option<T>; 4],
}

impl<T: Copy> PerTeam<T> {
    pub fn from_fn(teams: usize, mut value: impl FnMut(Team) -> T) -> Self {
        PerTeam { values: std::array::from_fn(|i| (i < teams).then(|| value(Team(i as u8)))) }
    }

    pub fn get(&self, team: Team) -> Option<T> {
        self.values[team.0 as usize]
    }

    pub fn iter(&self) -> impl Iterator<Item = (Team, T)> + '_ {
        self.values.iter().enumerate().filter_map(|(i, v)| v.map(|v| (Team(i as u8), v)))
    }
}

impl<T: Copy + Serialize> Serialize for PerTeam<T> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut map = s.serialize_map(None)?;
        for (team, value) in self.iter() {
            map.serialize_entry(team.name(), &value)?;
        }
        map.end()
    }
}

impl<'de, T: Copy + Deserialize<'de>> Deserialize<'de> for PerTeam<T> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let raw = std::collections::HashMap::<String, T>::deserialize(d)?;
        let mut values = [None; 4];
        for (key, value) in raw {
            if let Some(team) = Team::parse(&key) {
                values[team.0 as usize] = Some(value);
            }
        }
        Ok(PerTeam { values })
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Settings {
    pub unlimited_win: bool,
    pub allow_raise: bool,
    pub mode: GameMode,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { unlimited_win: false, allow_raise: false, mode: GameMode::Siadany }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Round {
    pub bet: i32,
    /// Seats still to act, next one first.
    pub queue: Seats,
    /// Queue as it was when the auction lap or trick started: card `i` on the table belongs to `lead[i]`.
    pub lead: Seats,
    pub table: Trick,
    pub trump: Option<Suit>,
    pub queued_trump: Option<Suit>,
    pub bid_winner: Seat,
    pub musik: Hand,
    pub passed: Seats,
    pub points: [i32; 4],
    pub won_take: [bool; 4],
    pub melds: ArrayVec<(Suit, Team), 8>,
    pub played: ArrayVec<(Seat, Card), 24>,
    pub given: ArrayVec<(Seat, Seat, Card), 24>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Core {
    pub settings: Settings,
    pub seats: usize,
    /// Bit per seat. Human hands are kept sorted, bot hands keep the order cards arrived in.
    bots: u8,
    pub phase: Phase,
    pub round_idx: i32,
    pub hands: [Hand; 4],
    /// Match totals per team after each round, oldest first, starting with 0.
    pub scores: [Vec<i32>; 4],
    pub round: Round,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoundSummary {
    pub round_bet: i32,
    pub did_we_won_bet: bool,
    pub my_team_score_from_cards: i32,
    pub opponent_score_from_cards: i32,
    pub my_team_meld_suits: Vec<u8>,
    pub opponent_meld_suits: Vec<u8>,
    pub my_team_final_score: i32,
    pub opponent_final_score: i32,
    pub other_players_score_from_cards: Vec<i32>,
    pub other_players_meld_suits: Vec<Vec<u8>>,
    pub other_players_final_scores: Vec<i32>,
}

pub struct Take {
    pub winner: Seat,
    pub points: i32,
    pub cards: Trick,
    pub round_over: bool,
}

fn round_to_10(value: i32) -> i32 {
    (value + 5) / 10 * 10
}

fn delta(scores: &[i32]) -> i32 {
    match scores {
        [] => 0,
        [only] => *only,
        [.., before, last] => last - before,
    }
}

pub fn take_card(hand: &mut Hand, card: Card) -> bool {
    match hand.iter().position(|c| *c == card) {
        Some(at) => {
            hand.remove(at);
            true
        }
        None => false,
    }
}

impl Core {
    pub fn new(settings: Settings, seats: usize, bots: u8) -> Rule<Core> {
        let fits = match settings.mode {
            GameMode::Siadany => seats == 4,
            GameMode::Standard => (2..=3).contains(&seats),
        };
        if !fits {
            return err("Game not ready to start");
        }
        let mut core = Core {
            settings,
            seats,
            bots,
            phase: Phase::Start,
            round_idx: 0,
            hands: Default::default(),
            scores: Default::default(),
            round: Round::starting_with(0, seats),
        };
        for team in core.teams() {
            core.scores[team.0 as usize].push(0);
        }
        Ok(core)
    }

    pub fn team_count(&self) -> usize {
        match self.settings.mode {
            GameMode::Siadany => 2,
            GameMode::Standard => self.seats,
        }
    }

    pub fn teams(&self) -> impl Iterator<Item = Team> + use<> {
        (0..self.team_count() as u8).map(Team)
    }

    pub fn team_of(&self, seat: Seat) -> Team {
        Team(seat % self.team_count() as u8)
    }

    pub fn is_bot(&self, seat: Seat) -> bool {
        self.bots >> seat & 1 == 1
    }

    /// Cards everyone holds when play starts.
    pub fn full_hand(&self) -> usize {
        24 / self.seats
    }

    /// The seat whose turn it is, or that acts next.
    pub fn current(&self) -> Seat {
        self.round.queue.first().copied().unwrap_or(self.round.bid_winner)
    }

    /// Seats after `seat` in turn order.
    pub fn others(&self, seat: Seat) -> impl Iterator<Item = Seat> + use<> {
        let n = self.seats as u8;
        (1..n).map(move |i| (seat + i) % n)
    }

    pub fn total(&self, team: Team) -> i32 {
        self.scores[team.0 as usize].last().copied().unwrap_or(0)
    }

    pub fn round_delta(&self, team: Team) -> i32 {
        delta(&self.scores[team.0 as usize])
    }

    pub fn deal(&mut self, rng: &mut fastrand::Rng) {
        let mut deck = Card::deck();
        rng.shuffle(&mut deck);
        let each = self.full_hand() - 1;
        let mut cards = deck.into_iter();
        self.hands = Default::default();
        for _ in 0..each {
            for seat in 0..self.seats {
                self.hands[seat].extend(cards.next());
            }
        }
        for seat in 0..self.seats as u8 {
            self.sort_hand(seat);
        }
        self.round.musik = cards.collect();
    }

    pub fn start(&mut self, rng: &mut fastrand::Rng) -> Rule {
        if self.phase != Phase::Start {
            return err("Invalid State!");
        }
        self.deal(rng);
        self.phase = Phase::Auction;
        Ok(())
    }

    fn sort_hand(&mut self, seat: Seat) {
        if self.is_bot(seat) {
            return;
        }
        let order = |suit| match suit {
            Suit::Hearts => 0,
            Suit::Diamonds => 1,
            Suit::Clubs => 2,
            Suit::Spades => 3,
        };
        self.hands[seat as usize].sort_by_key(|c| (order(c.suit()), std::cmp::Reverse(c.rank())));
    }

    fn require_turn(&self, seat: Seat) -> Rule {
        if self.round.queue.first() == Some(&seat) { Ok(()) } else { err("It's not your turn") }
    }

    fn advance_turn(&mut self) {
        let seats = self.seats;
        let round = &mut self.round;
        if !round.queue.is_empty() {
            round.queue.remove(0);
        }
        match self.phase {
            Phase::CardDistribution | Phase::IncreaseBet => round.queue = Seats::from_iter([round.bid_winner]),
            Phase::Auction if round.queue.is_empty() => {
                let first = round.lead[0];
                round.start_queue(first, seats);
                let Round { queue, passed, .. } = round;
                queue.retain(|seat| !passed.contains(seat));
            }
            _ => {}
        }
    }

    pub fn check_bid(&self, seat: Seat, bid: i32) -> Rule {
        if !matches!(self.phase, Phase::Auction | Phase::IncreaseBet) {
            return err("Invalid State!");
        }
        self.require_turn(seat)?;
        if bid <= self.round.bet {
            return err("Bid must be higher");
        }
        if bid % 10 != 0 {
            return err("Bid must be divisible by 10");
        }
        Ok(())
    }

    fn place_bid(&mut self, seat: Seat, bid: i32) {
        self.round.bet = bid;
        self.round.bid_winner = seat;
        if self.phase == Phase::IncreaseBet {
            self.mark_passed(seat);
            self.phase = Phase::CardDistribution;
        }
        self.advance_turn();
    }

    fn mark_passed(&mut self, seat: Seat) {
        if !self.round.passed.contains(&seat) {
            self.round.passed.push(seat);
        }
    }

    pub fn check_pass(&self, seat: Seat) -> Rule {
        if !matches!(self.phase, Phase::Auction | Phase::IncreaseBet) {
            return err("Invalid State!");
        }
        self.require_turn(seat)
    }

    fn pass_bid(&mut self, seat: Seat) {
        self.mark_passed(seat);
        if self.phase == Phase::IncreaseBet {
            self.phase = Phase::CardDistribution;
        } else if self.round.passed.len() == self.seats - 1 {
            self.phase = if self.settings.allow_raise { Phase::IncreaseBet } else { Phase::CardDistribution };
            let winner = self.round.bid_winner;
            let musik = std::mem::take(&mut self.round.musik);
            self.hands[winner as usize].extend(musik);
            self.sort_hand(winner);
        }
        self.advance_turn();
    }

    pub fn check_give(&self, from: Seat, card: Card, to: Seat) -> Rule {
        if self.phase != Phase::CardDistribution {
            return err("Invalid State!");
        }
        if from == to {
            return err("Can't give yourself a card!");
        }
        self.require_turn(from)?;
        if to as usize >= self.seats {
            return err("Target player not found in room");
        }
        if self.hands[to as usize].len() >= self.full_hand() {
            return err("Target player already has enough cards");
        }
        if self.hands[from as usize].len() <= self.full_hand() {
            return err("You have already distributed all your cards");
        }
        if !self.hands[from as usize].contains(&card) {
            return Err(RuleError::new(format!("You don't have a card {}", card.name())));
        }
        Ok(())
    }

    fn give_card(&mut self, from: Seat, card: Card, to: Seat) {
        take_card(&mut self.hands[from as usize], card);
        self.hands[to as usize].push(card);
        self.round.given.push((from, to, card));
        let full = self.full_hand();
        if self.hands[..self.seats].iter().all(|h| h.len() == full) {
            for seat in 0..self.seats as u8 {
                self.sort_hand(seat);
            }
            self.phase = Phase::Playing;
            let winner = self.round.bid_winner;
            self.round.start_queue(winner, self.seats);
        } else {
            self.advance_turn();
        }
    }

    pub fn check_play(&self, seat: Seat, card: Card) -> Rule {
        if self.round.queue.first() != Some(&seat) {
            return err("Not your turn");
        }
        let hand = &self.hands[seat as usize];
        if !hand.contains(&card) {
            return err("Card not in hand");
        }
        if self.phase != Phase::Playing {
            return Err(RuleError::new(format!("Invalid gamePhase:{}", self.phase.name())));
        }
        if !can_play(card, hand, &self.round.table, self.round.trump) {
            return err("Cannot play that card");
        }
        Ok(())
    }

    fn play_card(&mut self, seat: Seat, card: Card) {
        let team = self.team_of(seat);
        let hand = &mut self.hands[seat as usize];
        take_card(hand, card);
        let round = &mut self.round;
        if registers_meld(self.settings.mode, card, &round.table, hand) {
            if round.table.is_empty() {
                round.trump = Some(card.suit());
            } else {
                round.queued_trump = Some(card.suit());
            }
            round.melds.push((card.suit(), team));
        }
        round.table.push(card);
        round.played.push((seat, card));
        if round.table.len() == self.seats {
            self.phase = Phase::ShowTable;
        } else {
            self.advance_turn();
        }
    }

    pub fn check(&self, seat: Seat, action: Action) -> Rule {
        match action {
            Action::Pass => self.check_pass(seat),
            Action::Bid(bid) => self.check_bid(seat, bid),
            Action::Give(card, to) => self.check_give(seat, card, to),
            Action::Play(card) => self.check_play(seat, card),
        }
    }

    /// Applies an action that already went through [`Core::check`].
    fn apply_checked(&mut self, seat: Seat, action: Action) {
        match action {
            Action::Pass => self.pass_bid(seat),
            Action::Bid(bid) => self.place_bid(seat, bid),
            Action::Give(card, to) => self.give_card(seat, card, to),
            Action::Play(card) => self.play_card(seat, card),
        }
    }

    pub fn apply(&mut self, seat: Seat, action: Action) -> Rule {
        self.check(seat, action)?;
        self.apply_checked(seat, action);
        Ok(())
    }

    /// Everything `seat` may do now. Bids are listed up to [`MAX_LISTED_BID`].
    pub fn legal_actions(&self, seat: Seat) -> Vec<Action> {
        let hand = &self.hands[seat as usize];
        match self.phase {
            Phase::Auction | Phase::IncreaseBet => std::iter::once(Action::Pass)
                .chain((self.round.bet + 10..=MAX_LISTED_BID).step_by(10).map(Action::Bid))
                .collect(),
            Phase::CardDistribution => {
                let targets: Seats = (0..self.seats as u8)
                    .filter(|to| *to != seat && self.hands[*to as usize].len() < self.full_hand())
                    .collect();
                hand.iter().flat_map(|card| targets.iter().map(|to| Action::Give(*card, *to))).collect()
            }
            Phase::Playing => hand
                .iter()
                .filter(|card| can_play(**card, hand, &self.round.table, self.round.trump))
                .map(|card| Action::Play(*card))
                .collect(),
            _ => Vec::new(),
        }
    }

    pub fn take_winner(&self) -> Option<Seat> {
        let table = &self.round.table;
        let lead = table.first()?;
        let suit = match self.round.trump {
            Some(trump) if table.iter().any(|c| c.suit() == trump) => trump,
            _ => lead.suit(),
        };
        let (at, _) = table.iter().enumerate().filter(|(_, c)| c.suit() == suit).max_by_key(|(_, c)| c.rank())?;
        self.round.lead.get(at).copied()
    }

    /// Moves the trick on the table to its winner, who leads the next one.
    pub fn collect_take(&mut self) -> Rule<Take> {
        let Some(winner) = self.take_winner() else { return err("No cards on the table") };
        let team = self.team_of(winner).0 as usize;
        let round = &mut self.round;
        let cards = std::mem::take(&mut round.table);
        let points = cards.iter().map(|c| c.points()).sum();
        if let Some(queued) = round.queued_trump.take() {
            round.trump = Some(queued);
        }
        round.points[team] += points;
        round.won_take[team] = true;
        round.start_queue(winner, self.seats);
        self.phase = Phase::Playing;
        Ok(Take { winner, points, cards, round_over: self.hands[..self.seats].iter().all(|h| h.is_empty()) })
    }

    /// Fixes turn queues that cannot be right. Tables saved by the .NET server right after the cards
    /// were given out hold only the auction winner in the queue.
    pub fn repair_queue(&mut self) {
        let (seats, winner) = (self.seats, self.round.bid_winner);
        let round = &mut self.round;
        let broken = match self.phase {
            Phase::Playing => round.queue.len() + round.table.len() != seats,
            phase => phase.awaits_player() && round.queue.is_empty(),
        };
        if broken && round.table.is_empty() {
            round.start_queue(winner, seats);
        }
    }

    fn meld_suits(&self, team: Team) -> impl Iterator<Item = Suit> + '_ {
        // Melds count only for a team that won at least one trick.
        let counted = self.round.won_take[team.0 as usize];
        self.round.melds.iter().filter(move |(_, t)| counted && *t == team).map(|(suit, _)| *suit)
    }

    fn meld_points(&self, team: Team) -> i32 {
        self.meld_suits(team).map(Suit::meld_points).sum()
    }

    /// Adds the finished round to the match totals. Returns true when the match is over.
    pub fn score_round(&mut self) -> bool {
        let bidders = self.team_of(self.round.bid_winner);
        for team in self.teams() {
            let cards = self.round.points[team.0 as usize];
            let melds = self.meld_points(team);
            let total = self.total(team);
            let gained = if team == bidders {
                match cards + melds {
                    made if made < self.round.bet => -self.round.bet,
                    made if self.settings.unlimited_win => round_to_10(made),
                    _ => self.round.bet,
                }
            } else if total < SCORE_FREEZE {
                round_to_10(cards) + melds
            } else {
                0
            };
            self.scores[team.0 as usize].push(total + gained);
        }
        self.teams().any(|team| self.total(team).abs() >= WIN_POINTS)
    }

    /// Deals the next round. The winner of the last trick opens the auction.
    pub fn next_round(&mut self, rng: &mut fastrand::Rng) {
        self.round = Round::starting_with(self.round.lead[0], self.seats);
        self.phase = Phase::Auction;
        self.round_idx += 1;
        self.deal(rng);
    }

    pub fn summary(&self, team: Team) -> RoundSummary {
        let codes = |team: Team| self.meld_suits(team).map(Suit::code).collect::<Vec<u8>>();
        let rivals: ArrayVec<Team, 4> = self.teams().filter(|t| *t != team).collect();
        // Each player is a team of their own in Standard, so seat order is team order.
        let listed: ArrayVec<Team, 4> = match self.settings.mode {
            GameMode::Standard => self.others(team.0).map(|seat| self.team_of(seat)).collect(),
            GameMode::Siadany => ArrayVec::new(),
        };
        let cards = |team: Team| self.round.points[team.0 as usize];
        RoundSummary {
            round_bet: self.round.bet,
            did_we_won_bet: self.team_of(self.round.bid_winner) == team,
            my_team_score_from_cards: cards(team),
            opponent_score_from_cards: rivals.iter().map(|t| cards(*t)).sum(),
            my_team_meld_suits: codes(team),
            opponent_meld_suits: rivals.iter().flat_map(|t| codes(*t)).collect(),
            my_team_final_score: self.round_delta(team),
            opponent_final_score: rivals.iter().map(|t| self.round_delta(*t)).sum(),
            other_players_score_from_cards: listed.iter().map(|t| cards(*t)).collect(),
            other_players_meld_suits: listed.iter().map(|t| codes(*t)).collect(),
            other_players_final_scores: listed.iter().map(|t| self.round_delta(*t)).collect(),
        }
    }

    /// Winners of a finished match: everyone at 1000 or more, otherwise the best total.
    pub fn winners(&self) -> ArrayVec<Team, 4> {
        let reached: ArrayVec<Team, 4> = self.teams().filter(|t| self.total(*t) >= WIN_POINTS).collect();
        if !reached.is_empty() {
            return reached;
        }
        let best = self.teams().map(|t| self.total(t)).max().unwrap_or(0);
        self.teams().filter(|t| self.total(*t) == best).collect()
    }

    /// Redeals the cards `actor` cannot see. Their own hand, the table, played cards and the cards
    /// they gave away stay put, and so do all hand sizes.
    pub fn shuffle_hidden(&mut self, actor: Seat, rng: &mut fastrand::Rng) {
        let known = |round: &Round, seat: Seat, card: Card| round.given.contains(&(actor, seat, card));
        let mut hidden = self.round.musik.clone();
        for seat in self.others(actor) {
            hidden.extend(self.hands[seat as usize].iter().copied().filter(|c| !known(&self.round, seat, *c)));
        }
        rng.shuffle(&mut hidden);
        for seat in self.others(actor) {
            for card in self.hands[seat as usize].iter_mut() {
                if !known(&self.round, seat, *card) {
                    *card = hidden.pop().expect("as many cards go back as were taken");
                }
            }
        }
        self.round.musik = hidden;
    }
}

impl Round {
    fn starting_with(first: Seat, seats: usize) -> Round {
        let mut round = Round {
            bet: START_BID,
            queue: Seats::new(),
            lead: Seats::new(),
            table: Trick::new(),
            trump: None,
            queued_trump: None,
            // Until somebody bids, the 100 belongs to the player who acts last.
            bid_winner: (first + seats as u8 - 1) % seats as u8,
            musik: Hand::new(),
            passed: Seats::new(),
            points: [0; 4],
            won_take: [false; 4],
            melds: ArrayVec::new(),
            played: ArrayVec::new(),
            given: ArrayVec::new(),
        };
        round.start_queue(first, seats);
        round
    }

    fn start_queue(&mut self, first: Seat, seats: usize) {
        self.lead = (0..seats as u8).map(|i| (first + i) % seats as u8).collect();
        self.queue = self.lead.clone();
    }
}

#[derive(Clone, Debug)]
pub struct Player {
    /// Empty while the player is away.
    pub connection_id: String,
    pub id: String,
    pub nickname: String,
    pub is_bot: bool,
    pub avatar: Option<String>,
}

pub const BOT_PREFIX: &str = "AI_";

impl Player {
    pub fn human(connection_id: impl Into<String>, nickname: impl Into<String>, id: Option<String>) -> Player {
        Player {
            connection_id: connection_id.into(),
            id: id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
            nickname: nickname.into(),
            is_bot: false,
            avatar: None,
        }
    }

    pub fn bot(nickname: impl Into<String>) -> Player {
        let nickname = nickname.into();
        Player {
            connection_id: format!("{BOT_PREFIX}{nickname}"),
            id: uuid::Uuid::new_v4().to_string(),
            nickname,
            is_bot: true,
            avatar: None,
        }
    }
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RematchVoteState {
    pub votes_needed: usize,
    pub votes_count: usize,
    pub voted_player_ids: Vec<String>,
    pub declined_player_ids: Vec<String>,
    pub voted_player_nicknames: Vec<String>,
    pub declined_player_nicknames: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct MoveRecord {
    pub round: i32,
    pub seat: Seat,
    pub action: String,
    pub bot: bool,
    pub options: Vec<(String, Option<f32>)>,
}

pub struct Game {
    pub(crate) started: Option<std::time::SystemTime>,
    pub(crate) history: Vec<MoveRecord>,
    pub code: String,
    pub game_id: String,
    pub(crate) last_activity: std::time::SystemTime,
    pub is_public: bool,
    /// In seat order.
    pub players: Vec<Player>,
    pub core: Core,
    pub step_idx: i32,
    pub log_source: Option<&'static str>,
    pub admin_spectators: Vec<String>,
    pub public_spectators: Vec<String>,
    away: Seats,
    votes: Seats,
    declines: Seats,
    rematch_started: bool,
    logger: Option<Arc<TrajectoryLogger>>,
    rng: fastrand::Rng,
}

pub fn new_rng() -> fastrand::Rng {
    let mut seed = [0u8; 8];
    getrandom::fill(&mut seed).expect("system randomness");
    fastrand::Rng::with_seed(u64::from_le_bytes(seed))
}

impl Game {
    /// `players` come in seat order; in Siadany seats 0 and 2 play against 1 and 3.
    pub fn new(
        code: String,
        players: Vec<Player>,
        settings: Settings,
        is_public: bool,
        logger: Option<Arc<TrajectoryLogger>>,
    ) -> Rule<Game> {
        let bots = players.iter().enumerate().fold(0u8, |mask, (i, p)| mask | (p.is_bot as u8) << i);
        let core = Core::new(settings, players.len(), bots)?;
        Ok(Game {
            started: Some(std::time::SystemTime::now()),
            history: Vec::new(),
            code,
            last_activity: std::time::SystemTime::now(),
            game_id: uuid::Uuid::new_v4().simple().to_string(),
            is_public,
            players,
            core,
            step_idx: 0,
            log_source: None,
            admin_spectators: Vec::new(),
            public_spectators: Vec::new(),
            away: Seats::new(),
            votes: Seats::new(),
            declines: Seats::new(),
            rematch_started: false,
            logger: logger.filter(|l| l.enabled()),
            rng: new_rng(),
        })
    }

    pub fn seed(&mut self, seed: u64) {
        self.rng = fastrand::Rng::with_seed(seed);
    }

    pub fn phase(&self) -> Phase {
        self.core.phase
    }

    pub fn player(&self, seat: Seat) -> &Player {
        &self.players[seat as usize]
    }

    pub fn start(&mut self) -> Rule {
        self.core.start(&mut self.rng)?;
        self.log("game_start", |_| {});
        self.log("round_start", |_| {});
        Ok(())
    }

    pub fn act(&mut self, seat: Seat, action: Action) -> Rule {
        self.core.check(seat, action)?;
        if self.logger.is_some() {
            self.step_idx += 1;
            let actor = telemetry::Actor {
                player_id: self.player(seat).id.clone(),
                seat,
                team: Some(self.core.team_of(seat)),
                is_bot: self.player(seat).is_bot,
            };
            let legal = self.core.legal_actions(seat);
            self.log("decision", |ev| {
                ev.actor = Some(actor);
                ev.action = Some(action.into());
                ev.legal_actions = Some(legal);
            });
        }
        self.core.apply_checked(seat, action);
        Ok(())
    }

    /// Finishes the trick on the table. Returns a summary per team when a round ended and another follows.
    pub fn complete_take(&mut self) -> Rule<Option<Vec<RoundSummary>>> {
        let Some(winner) = self.core.take_winner() else { return err("No cards on the table") };
        self.core.phase = Phase::Playing;
        if self.logger.is_some() {
            let trick = telemetry::Trick {
                winner_seat: winner,
                winner_player_id: self.player(winner).id.clone(),
                points: self.core.round.table.iter().map(|c| c.points()).sum(),
                cards: self.core.round.table.to_vec(),
            };
            self.log("trick_end", |ev| ev.trick = Some(trick));
        }
        if !self.core.collect_take()?.round_over {
            return Ok(None);
        }

        let game_over = self.core.score_round();
        if self.logger.is_some() {
            let core = &self.core;
            let round = telemetry::RoundResult {
                team_round_points: PerTeam::from_fn(core.team_count(), |t| core.round.points[t.0 as usize]),
                team_score_after: PerTeam::from_fn(core.team_count(), |t| core.total(t)),
                team_score_delta: PerTeam::from_fn(core.team_count(), |t| core.round_delta(t)),
                bid: core.round.bet,
                bid_winner_seat: Some(core.round.bid_winner),
                game_over,
            };
            self.log("round_end", |ev| ev.round = Some(round));
        }
        if game_over {
            self.core.phase = Phase::GameOver;
            let core = &self.core;
            let result = telemetry::GameResult {
                final_scores: PerTeam::from_fn(core.team_count(), |t| core.total(t)),
                winning_teams: core.winners().to_vec(),
            };
            self.log("game_end", |ev| ev.game = Some(result));
            return Ok(None);
        }
        let summaries = self.core.teams().map(|team| self.core.summary(team)).collect();
        self.core.next_round(&mut self.rng);
        self.log("round_start", |_| {});
        Ok(Some(summaries))
    }

    fn log(&self, event_type: &'static str, fill: impl FnOnce(&mut telemetry::Event)) {
        if let Some(logger) = &self.logger {
            let mut event = telemetry::Event::of(self, event_type);
            fill(&mut event);
            logger.append(&event);
        }
    }

    pub fn seat_by_connection(&self, connection_id: &str) -> Option<Seat> {
        if connection_id.is_empty() {
            return None;
        }
        self.players.iter().position(|p| p.connection_id == connection_id).map(|i| i as Seat)
    }

    pub fn seat_by_user(&self, user_id: &str) -> Option<Seat> {
        if user_id.trim().is_empty() {
            return None;
        }
        self.players.iter().position(|p| !p.is_bot && p.id == user_id).map(|i| i as Seat)
    }

    /// The human at this connection, or the same person after their socket changed.
    pub fn find_actor(&mut self, connection_id: &str, user_id: Option<&str>) -> Option<Seat> {
        if let Some(seat) = self.seat_by_connection(connection_id) {
            return Some(seat);
        }
        let seat = self.seat_by_user(user_id?)?;
        self.reconnect(seat, connection_id);
        Some(seat)
    }

    pub fn reconnect(&mut self, seat: Seat, connection_id: &str) {
        self.players[seat as usize].connection_id = connection_id.to_owned();
        self.away.retain(|s| *s != seat);
    }

    pub fn pause(&mut self, seat: Seat) {
        if !self.away.contains(&seat) {
            self.away.push(seat);
        }
    }

    /// Leaves for good: nobody can come back to this seat.
    pub fn abandon(&mut self, seat: Seat) {
        self.pause(seat);
        self.votes.retain(|s| *s != seat);
        self.declines.retain(|s| *s != seat);
        let player = &mut self.players[seat as usize];
        player.connection_id = "NULL".into();
        player.id = "NULL".into();
        player.nickname = "UNKNOWN".into();
    }

    /// Used after a restart: every human has to connect again.
    pub fn mark_humans_away(&mut self) {
        for seat in 0..self.players.len() {
            if !self.players[seat].is_bot {
                self.players[seat].connection_id.clear();
                self.pause(seat as Seat);
            }
        }
    }

    pub fn away(&self) -> &[Seat] {
        &self.away
    }

    pub fn all_humans_left(&self) -> bool {
        self.away.len() == self.players.iter().filter(|p| !p.is_bot).count()
    }

    pub fn can_receive(&self, seat: Seat) -> bool {
        let player = self.player(seat);
        !player.is_bot && !player.connection_id.is_empty() && player.connection_id != "NULL"
    }

    pub fn active_humans(&self) -> Seats {
        (0..self.players.len() as Seat).filter(|s| self.can_receive(*s) && !self.away.contains(s)).collect()
    }

    pub fn rematch_state(&self) -> RematchVoteState {
        let active = self.active_humans();
        let pick = |from: &Seats, field: fn(&Player) -> &String| -> Vec<String> {
            active.iter().filter(|s| from.contains(s)).map(|s| field(self.player(*s)).clone()).collect()
        };
        RematchVoteState {
            votes_needed: active.len(),
            votes_count: active.iter().filter(|s| self.votes.contains(s)).count(),
            voted_player_ids: pick(&self.votes, |p| &p.id),
            declined_player_ids: pick(&self.declines, |p| &p.id),
            voted_player_nicknames: pick(&self.votes, |p| &p.nickname),
            declined_player_nicknames: pick(&self.declines, |p| &p.nickname),
        }
    }

    pub fn vote_rematch(&mut self, seat: Seat, accept: bool) {
        self.clear_vote(seat);
        if accept { self.votes.push(seat) } else { self.declines.push(seat) }
    }

    pub fn clear_vote(&mut self, seat: Seat) {
        self.votes.retain(|s| *s != seat);
        self.declines.retain(|s| *s != seat);
    }

    /// True exactly once: when every human still here wants another game.
    pub fn try_start_rematch(&mut self) -> bool {
        let state = self.rematch_state();
        if self.rematch_started || state.votes_needed == 0 || state.votes_count < state.votes_needed {
            return false;
        }
        self.rematch_started = true;
        true
    }

    /// Text form of the rules state, used to compare a restored table with the original.
    pub fn describe(&self) -> String {
        format!("{:?}", self.core)
    }
}
