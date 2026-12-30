use crate::action::Action;
use crate::card::{Card, Rank, can_play, marriages};
use crate::game::{Core, Phase, Seat};

const MAX_BID: i32 = 220;

/// How high this hand is worth bidding, with up to 20% of random optimism.
fn worth(hand: &[Card], rng: &mut fastrand::Rng) -> i32 {
    let pairs = marriages(hand);
    let melds: i32 = pairs.iter().map(|s| s.meld_points()).sum();
    // A lone queen or king may still find its partner in the musik.
    let halves: i32 = hand
        .iter()
        .filter(|c| matches!(c.rank(), Rank::Queen | Rank::King) && !pairs.contains(&c.suit()))
        .map(|c| c.suit().meld_points() / 5)
        .sum();
    let mut value = melds + halves + hand.iter().map(|c| c.points()).sum::<i32>();
    let optimism = value / 5;
    if optimism > 0 {
        value += rng.i32(0..optimism);
    }
    if value == 0 {
        return MAX_BID;
    }
    (50 + 10 * pairs.len() as i32 + value).min(MAX_BID)
}

fn cheapest(cards: impl Iterator<Item = Card>) -> Option<Card> {
    cards.min_by_key(|c| c.rank())
}

fn card_to_give(hand: &[Card]) -> Option<Card> {
    let pairs = marriages(hand);
    let mut queens = hand.iter().copied().filter(|c| c.rank() == Rank::Queen);
    match queens.clone().any(|c| !pairs.contains(&c.suit())) {
        true => queens.next(),
        false => cheapest(hand.iter().copied()),
    }
}

/// Picks among playable cards: an off-suit queen if there is one, else the cheapest card that is not a king.
pub fn choose_card(options: &[Card], last_on_table: Option<Card>) -> Option<Card> {
    if let ([only], _) = (options, last_on_table) {
        return Some(*only);
    }
    last_on_table
        .and_then(|last| options.iter().copied().find(|c| c.rank() == Rank::Queen && c.suit() != last.suit()))
        .or_else(|| cheapest(options.iter().copied().filter(|c| c.rank() != Rank::King)))
        .or_else(|| cheapest(options.iter().copied()))
}

/// The heuristic's move for `seat`, without applying it.
pub fn suggest(core: &Core, seat: Seat, rng: &mut fastrand::Rng) -> Option<Action> {
    let hand = &core.hands[seat as usize];
    let bet = core.round.bet;
    match core.phase {
        Phase::Auction => Some(if bet + 10 <= worth(hand, rng) { Action::Bid(bet + 10) } else { Action::Pass }),
        Phase::IncreaseBet => {
            let top = worth(hand, rng) / 10 * 10;
            Some(if top > bet { Action::Bid(top) } else { Action::Pass })
        }
        Phase::CardDistribution => {
            let target = core.others(seat).min_by_key(|s| core.hands[*s as usize].len())?;
            Some(Action::Give(card_to_give(hand)?, target))
        }
        Phase::Playing => {
            let table = &core.round.table;
            let options: crate::card::Hand =
                hand.iter().copied().filter(|c| can_play(*c, hand, table, core.round.trump)).collect();
            choose_card(&options, table.last().copied()).map(Action::Play)
        }
        _ => None,
    }
}
