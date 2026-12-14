//! The deal (AC-5, A2): 12 cards each in batches of four, then the four-card widow.
//!
//! Mirrors Hokm's shuffle subdivision without importing the Hokm module (plan D1): the same seed and
//! hand number produce the same deck in both games, which keeps one replay story for the whole crate.

use crate::core::card::Card;
use crate::core::deck::Deck;
use crate::core::seat::{Seat, SEATS};
use crate::rng::Rng;

/// Cards per seat after the deal (AC-5).
pub const PER_SEAT: usize = 12;
/// One batch: every seat takes this many before the next round (AC-5).
pub const BATCH: usize = 4;
/// The widow: the four cards left after the deal (AC-5).
pub const WIDOW: usize = 4;

/// The four hands, indexed by `Seat as usize`.
pub type Hands = [Vec<Card>; SEATS];

/// The shuffled deck for hand `hand_no` of a match seeded with `seed` (AC-28).
pub fn deck_for(seed: u64, hand_no: u16) -> Vec<Card> {
    let seed = seed ^ (hand_no as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    Deck::shuffled(&mut Rng::new(seed)).into_cards().to_vec()
}

/// Deals three batches of four, anticlockwise from the dealer, and returns the rest as the widow.
///
/// One shuffle, every card in exactly one place: a hand holds 12 and the widow 4, so 52 are
/// accounted for at every point (AC-5).
pub fn deal(seed: u64, hand_no: u16, dealer: Seat) -> (Hands, Vec<Card>) {
    let mut cards = deck_for(seed, hand_no).into_iter();
    let mut hands: Hands = std::array::from_fn(|_| Vec::new());
    for _ in 0..(PER_SEAT / BATCH) {
        let mut seat = dealer;
        for _ in 0..SEATS {
            for _ in 0..BATCH {
                // The deck is always 52, so this cannot be empty; `next` rather than indexing keeps
                // "one card, one place" local to the deal.
                if let Some(card) = cards.next() {
                    hands[seat as usize].push(card);
                }
            }
            seat = seat.next();
        }
    }
    let widow: Vec<Card> = cards.collect();
    debug_assert_eq!(widow.len(), WIDOW, "the deal leaves exactly the widow");
    (hands, widow)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn ac5_every_card_is_in_exactly_one_place() {
        for seed in [0, 1, 7, 42, u64::MAX] {
            let (hands, widow) = deal(seed, 1, Seat::South);
            let mut seen = BTreeSet::<Card>::new();
            for hand in &hands {
                assert_eq!(hand.len(), PER_SEAT, "seed {seed}");
                for card in hand {
                    assert!(seen.insert(*card), "seed {seed}: {card} duplicated");
                }
            }
            assert_eq!(widow.len(), WIDOW);
            for card in &widow {
                assert!(seen.insert(*card), "seed {seed}: widow duplicates a hand");
            }
            assert_eq!(seen.len(), 52);
        }
    }

    #[test]
    fn ac5_the_same_seed_deals_the_same_hand_and_a_new_one_does_not() {
        assert_eq!(deal(7, 1, Seat::East), deal(7, 1, Seat::East));
        assert_ne!(deal(7, 1, Seat::East), deal(8, 1, Seat::East));
        assert_ne!(deal(7, 1, Seat::East), deal(7, 2, Seat::East));
    }

    #[test]
    fn ac5_batches_go_anticlockwise_from_the_dealer() {
        // Four cards per seat per batch: the dealer's first four are cards 1-4 in deck order.
        let deck = deck_for(7, 1);
        let (hands, _) = deal(7, 1, Seat::West);
        assert_eq!(&hands[Seat::West as usize][..4], &deck[..4]);
        assert_eq!(&hands[Seat::South as usize][..4], &deck[4..8]);
        assert_eq!(&hands[Seat::East as usize][..4], &deck[8..12]);
        assert_eq!(&hands[Seat::North as usize][..4], &deck[12..16]);
    }
}
