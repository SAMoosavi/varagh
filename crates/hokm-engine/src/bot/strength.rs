//! What a 12-card hand is worth in Shelem, as one integer (plan D8, AC-29/AC-30).
//!
//! No trump exists when the bid is made, so every suit is judged as if it may become trump: card
//! points, one quick trick per suit where the top card is held, and a small allowance for length and
//! for a suit that will be ruffed. Halves are counted in halves so the arithmetic stays integer
//! (plan D4: no floats anywhere a bot decides).

use crate::core::card::{Card, Suit};
use crate::shelem::scoring::card_points;

/// A quick trick is worth its 5 points, doubled for the half-unit arithmetic below.
const TRICK_HALVES: u16 = 10;

/// Point estimate of the hand, in Shelem points. Twelve cards average about 33; a hand good enough
/// to open sits in the high thirties.
pub(crate) fn estimate(hand: &[Card]) -> u16 {
    let mut halves: u16 = hand.iter().map(|card| 2 * card_points(*card)).sum();

    for suit in Suit::ALL {
        let held: Vec<Card> = hand
            .iter()
            .copied()
            .filter(|card| card.suit == suit)
            .collect();
        let length = held.len() as u16;
        let has = |rank| held.iter().any(|card| card.rank == rank);

        // The makeable tricks in a suit: the ace always, a guarded king usually, a guarded queen
        // when the suit is long enough to protect it.
        if has(crate::core::card::Rank::Ace) {
            halves += TRICK_HALVES;
        } else if has(crate::core::card::Rank::King) && length >= 3 {
            halves += TRICK_HALVES / 2;
        } else if has(crate::core::card::Rank::Queen) && length >= 4 {
            halves += TRICK_HALVES / 4;
        }
        // Length is itself worth a trick once the suit can be run; a void is worth a ruff.
        if length >= 5 {
            halves += TRICK_HALVES / 2;
        }
        if length == 0 {
            halves += TRICK_HALVES / 2;
        } else if length == 1 {
            halves += TRICK_HALVES / 4;
        }
    }

    halves / 2
}
