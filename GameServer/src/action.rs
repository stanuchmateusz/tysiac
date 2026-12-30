//! A single decision of a player. Text form: `pass`, `bid:120`, `give:10H:2`, `play:AS`.

use serde::{Serialize, Serializer};

use crate::card::Card;
use crate::game::Seat;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Action {
    Pass,
    Bid(i32),
    Give(Card, Seat),
    Play(Card),
}

impl Action {
    pub fn parse(raw: &str) -> Option<Action> {
        let mut parts = raw.split(':');
        let action = match parts.next()? {
            "pass" => Action::Pass,
            "bid" => Action::Bid(parts.next()?.parse().ok()?),
            "give" => Action::Give(Card::parse(parts.next()?)?, parts.next()?.parse().ok()?),
            "play" => Action::Play(Card::parse(parts.next()?)?),
            _ => return None,
        };
        parts.next().is_none().then_some(action)
    }
}

impl std::fmt::Display for Action {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Action::Pass => f.write_str("pass"),
            Action::Bid(bid) => write!(f, "bid:{bid}"),
            Action::Give(card, seat) => write!(f, "give:{}:{seat}", card.name()),
            Action::Play(card) => write!(f, "play:{}", card.name()),
        }
    }
}

impl Serialize for Action {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_str(self)
    }
}
