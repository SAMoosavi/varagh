//! The deal (AC-13, research line 32): one shuffle, then 5 / 4 / 4 cards per seat, hâkem first.

use crate::core::card::Card;
use crate::core::deck::Deck;
use crate::core::seat::{Seat, SEATS};
use crate::rng::Rng;

/// Cards per seat in the three rounds, in order (research line 32).
pub const BATCHES: [usize; 3] = [5, 4, 4];

/// The four hands, indexed by `Seat as usize`.
pub type Hands = [Vec<Card>; SEATS];

/// The shuffled deck for hand `hand_no` of a match seeded with `seed`.
///
/// Each hand takes its own subdivision of the match seed, so a re-deal never depends on how many
/// actions the previous hand took, and the same seed replays the same match (AC-28).
pub fn deck_for(seed: u64, hand_no: u16) -> Vec<Card> {
    let seed = seed ^ (hand_no as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    Deck::shuffled(&mut Rng::new(seed)).into_cards().to_vec()
}

/// Deals `per_seat` cards to each seat, one at a time in anticlockwise order from `from` (research:
/// the hâkem is dealt first). A short deck deals what is left rather than panicking; the engine
/// always calls this with 52 cards, so that branch is unreachable in play.
pub fn deal_batch(hands: &mut Hands, deck: &mut Vec<Card>, from: Seat, per_seat: usize) {
    let mut seat = from;
    let take = (per_seat * SEATS).min(deck.len());
    for card in deck.drain(..take) {
        hands[seat as usize].push(card);
        seat = seat.next();
    }
}
