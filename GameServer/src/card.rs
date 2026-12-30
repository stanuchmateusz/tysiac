//! Cards and the stateless rules that work on them.
//!
//! A card is one byte: `suit * 6 + rank`. Ranks are ordered by value, so comparing two cards of
//! the same suit is an integer compare, and the byte is also the card index used by the bot model.

use arrayvec::ArrayVec;
use serde::ser::SerializeStruct;
use serde::{Deserialize, Deserializer, Serialize, Serializer};

pub const DECK_SIZE: usize = 24;
pub type Hand = ArrayVec<Card, DECK_SIZE>;
pub type Trick = ArrayVec<Card, 4>;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Hash)]
#[repr(u8)]
pub enum Suit {
    Spades = 0,
    Clubs = 1,
    Hearts = 2,
    Diamonds = 3,
}

impl Suit {
    pub const ALL: [Suit; 4] = [Suit::Spades, Suit::Clubs, Suit::Hearts, Suit::Diamonds];

    /// Value on the wire (1-based, 0 means "no trump").
    pub fn code(self) -> u8 {
        self as u8 + 1
    }

    pub fn meld_points(self) -> i32 {
        match self {
            Suit::Hearts => 100,
            Suit::Diamonds => 80,
            Suit::Clubs => 60,
            Suit::Spades => 40,
        }
    }

    pub fn name(self) -> &'static str {
        ["Spades", "Clubs", "Hearts", "Diamonds"][self as usize]
    }

    pub fn parse(raw: &str) -> Option<Suit> {
        Suit::ALL.into_iter().find(|s| s.name().eq_ignore_ascii_case(raw))
    }
}

impl Serialize for Suit {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.name())
    }
}

impl<'de> Deserialize<'de> for Suit {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let raw = std::borrow::Cow::<str>::deserialize(d)?;
        Suit::parse(&raw).ok_or_else(|| serde::de::Error::custom("unknown suit"))
    }
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
#[repr(u8)]
pub enum Rank {
    Nine = 0,
    Jack = 1,
    Queen = 2,
    King = 3,
    Ten = 4,
    Ace = 5,
}

const RANKS: [Rank; 6] = [Rank::Nine, Rank::Jack, Rank::Queen, Rank::King, Rank::Ten, Rank::Ace];
const POINTS: [u8; 6] = [0, 2, 3, 4, 10, 11];
const RANK_CODES: [u8; 6] = [6, 4, 3, 2, 5, 1];
const NAMES: [&str; DECK_SIZE] = [
    "9S", "JS", "QS", "KS", "10S", "AS", "9C", "JC", "QC", "KC", "10C", "AC", "9H", "JH", "QH", "KH", "10H", "AH",
    "9D", "JD", "QD", "KD", "10D", "AD",
];

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub struct Card(u8);

impl Card {
    pub const fn new(rank: Rank, suit: Suit) -> Card {
        Card(suit as u8 * 6 + rank as u8)
    }

    pub fn deck() -> [Card; DECK_SIZE] {
        std::array::from_fn(|i| Card(i as u8))
    }

    pub fn index(self) -> usize {
        self.0 as usize
    }

    pub fn suit(self) -> Suit {
        Suit::ALL[(self.0 / 6) as usize]
    }

    pub fn rank(self) -> Rank {
        RANKS[(self.0 % 6) as usize]
    }

    pub fn points(self) -> i32 {
        POINTS[(self.0 % 6) as usize] as i32
    }

    pub fn name(self) -> &'static str {
        NAMES[self.0 as usize]
    }

    pub fn parse(raw: &str) -> Option<Card> {
        let raw = raw.trim();
        NAMES.iter().position(|n| n.eq_ignore_ascii_case(raw)).map(|i| Card(i as u8))
    }

    fn beats_same_suit(self, other: Card) -> bool {
        self.rank() > other.rank()
    }
}

impl std::fmt::Debug for Card {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.name())
    }
}

impl Serialize for Card {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut out = s.serialize_struct("Card", 4)?;
        out.serialize_field("rank", &RANK_CODES[(self.0 % 6) as usize])?;
        out.serialize_field("suit", &self.suit().code())?;
        out.serialize_field("points", &self.points())?;
        out.serialize_field("shortName", self.name())?;
        out.end()
    }
}

/// Serde helpers for the places where cards travel as short names ("10H").
pub mod short {
    use super::Card;
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(card: &Card, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(card.name())
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Card, D::Error> {
        let raw = std::borrow::Cow::<str>::deserialize(d)?;
        Card::parse(&raw).ok_or_else(|| serde::de::Error::custom("unknown card"))
    }

    pub mod opt {
        use super::Card;
        use serde::{Deserialize, Deserializer, Serializer};

        pub fn serialize<S: Serializer>(card: &Option<Card>, s: S) -> Result<S::Ok, S::Error> {
            match card {
                Some(card) => s.serialize_str(card.name()),
                None => s.serialize_none(),
            }
        }

        pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Card>, D::Error> {
            Ok(Option::<String>::deserialize(d)?.as_deref().and_then(Card::parse))
        }
    }

    /// Lists drop names that are not cards instead of failing, so one bad entry cannot lose a table.
    pub mod list {
        use super::Card;
        use serde::{Deserialize, Deserializer, Serializer};

        pub fn serialize<S: Serializer>(cards: &[Card], s: S) -> Result<S::Ok, S::Error> {
            s.collect_seq(cards.iter().map(|c| c.name()))
        }

        pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<Card>, D::Error> {
            Ok(Vec::<String>::deserialize(d)?.iter().filter_map(|n| Card::parse(n)).collect())
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum GameMode {
    Siadany = 0,
    Standard = 1,
}

impl GameMode {
    pub fn name(self) -> &'static str {
        match self {
            GameMode::Siadany => "Siadany",
            GameMode::Standard => "Standard",
        }
    }

    pub fn parse(raw: &str) -> Option<GameMode> {
        [GameMode::Siadany, GameMode::Standard].into_iter().find(|m| m.name().eq_ignore_ascii_case(raw))
    }

    pub fn from_code(code: i64) -> Option<GameMode> {
        match code {
            0 => Some(GameMode::Siadany),
            1 => Some(GameMode::Standard),
            _ => None,
        }
    }

    pub fn max_players(self) -> usize {
        match self {
            GameMode::Siadany => 4,
            GameMode::Standard => 3,
        }
    }
}

/// Highest card of `suit` among `cards`.
fn best_of(cards: &[Card], suit: Suit) -> Option<Card> {
    cards.iter().copied().filter(|c| c.suit() == suit).max_by_key(|c| c.rank())
}

/// Follow suit and beat it when possible; without the led suit play a trump that beats the table's
/// trumps; when neither is possible anything goes.
pub fn can_play(card: Card, hand: &[Card], table: &[Card], trump: Option<Suit>) -> bool {
    let Some(&lead) = table.first() else { return true };
    let led = lead.suit();
    let to_beat = best_of(table, led).unwrap_or(lead);

    if let Some(best) = best_of(hand, led) {
        return card.suit() == led && (card.beats_same_suit(to_beat) || !best.beats_same_suit(to_beat));
    }

    let Some(trump) = trump else { return true };
    let Some(my_best) = best_of(hand, trump) else { return true };
    if card.suit() == trump {
        return true;
    }
    best_of(table, trump).is_some_and(|highest| !my_best.beats_same_suit(highest))
}

/// Suits in which `cards` hold both the queen and the king, in the order they first appear.
pub fn marriages(cards: &[Card]) -> ArrayVec<Suit, 4> {
    let mut suits = ArrayVec::new();
    for card in cards {
        let suit = card.suit();
        if !suits.contains(&suit)
            && cards.contains(&Card::new(Rank::Queen, suit))
            && cards.contains(&Card::new(Rank::King, suit))
        {
            suits.push(suit);
        }
    }
    suits
}

/// Whether playing `card` announces a meld. `hand` is the hand after the card left it.
/// Both modes: leading a queen with the king in hand. Siadany also: a king put on a queen.
pub fn registers_meld(mode: GameMode, card: Card, table: &[Card], hand: &[Card]) -> bool {
    let queen_lead =
        table.is_empty() && card.rank() == Rank::Queen && hand.contains(&Card::new(Rank::King, card.suit()));
    let king_on_queen = mode == GameMode::Siadany
        && card.rank() == Rank::King
        && table.last() == Some(&Card::new(Rank::Queen, card.suit()));
    queen_lead || king_on_queen
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cards(raw: &str) -> Vec<Card> {
        raw.split_whitespace().map(|n| Card::parse(n).unwrap()).collect()
    }

    fn legal(hand: &str, table: &str, trump: Option<Suit>) -> Vec<&'static str> {
        let (hand, table) = (cards(hand), cards(table));
        hand.iter().filter(|c| can_play(**c, &hand, &table, trump)).map(|c| c.name()).collect()
    }

    #[test]
    fn names_points_and_json_match_the_wire_format() {
        for card in Card::deck() {
            assert_eq!(Card::parse(card.name()), Some(card));
        }
        assert_eq!(Card::parse("1S"), None);
        assert_eq!(Card::parse(""), None);
        assert_eq!(Card::deck().iter().map(|c| c.points()).sum::<i32>(), 120);
        assert_eq!(
            serde_json::to_string(&Card::parse("10H").unwrap()).unwrap(),
            r#"{"rank":5,"suit":3,"points":10,"shortName":"10H"}"#
        );
    }

    #[test]
    fn anything_leads() {
        assert_eq!(legal("9S AH QD", "", Some(Suit::Clubs)), ["9S", "AH", "QD"]);
    }

    #[test]
    fn must_follow_and_beat_when_possible() {
        assert_eq!(legal("9S KS AS QD", "QS", None), ["KS", "AS"]);
        assert_eq!(legal("9S JS QD", "AS", None), ["9S", "JS"]);
        // The card to beat is the highest of the led suit, not the led card itself.
        assert_eq!(legal("KS AS", "QS 10S", None), ["AS"]);
    }

    #[test]
    fn must_trump_when_void() {
        assert_eq!(legal("9H QD AD", "QS", Some(Suit::Hearts)), ["9H"]);
        assert_eq!(legal("9H AH QD", "QS JH", Some(Suit::Hearts)), ["9H", "AH"]);
        assert_eq!(legal("QD AC", "QS", Some(Suit::Hearts)), ["QD", "AC"]);
        assert_eq!(legal("QD AC", "QS", None), ["QD", "AC"]);
    }

    #[test]
    fn a_trump_that_cannot_win_does_not_have_to_be_played() {
        assert_eq!(legal("9H QD", "QS KH", Some(Suit::Hearts)), ["9H", "QD"]);
    }

    #[test]
    fn melds_when_leading_and_king_on_queen_only_in_siadany() {
        let queen = Card::parse("QH").unwrap();
        let king = Card::parse("KH").unwrap();
        for mode in [GameMode::Siadany, GameMode::Standard] {
            assert!(registers_meld(mode, queen, &[], &cards("KH 9S")));
            assert!(!registers_meld(mode, queen, &[], &cards("KS 9S")));
            assert!(!registers_meld(mode, queen, &cards("9H"), &cards("KH")));
            assert!(!registers_meld(mode, king, &[], &cards("QH")));
        }
        assert!(registers_meld(GameMode::Siadany, king, &cards("QH"), &[]));
        assert!(registers_meld(GameMode::Siadany, king, &cards("9H QH"), &[]));
        assert!(!registers_meld(GameMode::Siadany, king, &cards("QH 9H"), &[]));
        assert!(!registers_meld(GameMode::Siadany, king, &cards("QS"), &[]));
        assert!(!registers_meld(GameMode::Standard, king, &cards("QH"), &[]));
    }

    #[test]
    fn marriages_need_both_cards() {
        assert_eq!(marriages(&cards("QH KD KH QS")).as_slice(), [Suit::Hearts]);
        assert!(marriages(&cards("QH KD")).is_empty());
    }
}
