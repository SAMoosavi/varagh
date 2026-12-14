//! The deal (AC-2): all 52 cards, thirteen to each seat, no widow and no auction.
//!
//! Mirrors Shelem's shuffle and seed subdivision without importing it (plan D1): the same seed and
//! hand number shuffle the same deck in every game, which keeps one replay story for the crate.

use crate::core::card::Card;
use crate::core::deck::Deck;
use crate::core::seat::{Seat, SEATS};
use crate::rng::Rng;

/// Cards per seat: the 52 dealt evenly leave no widow (AC-2).
pub const PER_SEAT: usize = 13;

/// The four hands, indexed by `Seat as usize`.
pub type Hands = [Vec<Card>; SEATS];

/// The shuffled deck for hand `hand_no` of a match seeded with `seed` (AC-2).
pub fn deck_for(seed: u64, hand_no: u16) -> Vec<Card> {
    let seed = seed ^ (hand_no as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    Deck::shuffled(&mut Rng::new(seed)).into_cards().to_vec()
}

/// Deals one card at a time, anticlockwise from the dealer, for thirteen rounds.
///
/// One at a time rather than Shelem's batches of four: thirteen does not split into fours, and with
/// a full shuffle the batch size changes nothing a player can see (AC-2).
pub fn deal(seed: u64, hand_no: u16, dealer: Seat) -> Hands {
    let mut cards = deck_for(seed, hand_no).into_iter();
    let mut hands: Hands = std::array::from_fn(|_| Vec::new());
    let mut seat = dealer;
    for _ in 0..PER_SEAT {
        for _ in 0..SEATS {
            // The deck is always 52 = 13 × 4, so this cannot be empty; `next` rather than indexing
            // keeps "one card, one place" local to the deal.
            if let Some(card) = cards.next() {
                hands[seat as usize].push(card);
            }
            seat = seat.next();
        }
    }
    debug_assert_eq!(cards.next(), None, "the deal takes the whole deck");
    hands
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn ac2_every_card_is_dealt_once_and_each_seat_holds_thirteen() {
        for seed in [0, 1, 7, 42, u64::MAX] {
            let hands = deal(seed, 1, Seat::South);
            let mut seen = BTreeSet::<Card>::new();
            for hand in &hands {
                assert_eq!(hand.len(), PER_SEAT, "seed {seed}");
                for card in hand {
                    assert!(seen.insert(*card), "seed {seed}: {card} duplicated");
                }
            }
            assert_eq!(seen.len(), 52, "every card is in exactly one hand");
        }
    }

    #[test]
    fn ac2_the_same_seed_and_hand_deal_the_same_hands_and_a_new_one_does_not() {
        assert_eq!(deal(7, 1, Seat::East), deal(7, 1, Seat::East));
        assert_ne!(deal(7, 1, Seat::East), deal(8, 1, Seat::East));
        assert_ne!(deal(7, 1, Seat::East), deal(7, 2, Seat::East));
    }

    #[test]
    fn ac2_the_deal_walks_anticlockwise_from_the_dealer_one_card_at_a_time() {
        let deck = deck_for(7, 1);
        let hands = deal(7, 1, Seat::West);
        // West → South → East → North, so the dealer's second card is the fifth in deck order.
        assert_eq!(hands[Seat::West as usize][0], deck[0]);
        assert_eq!(hands[Seat::South as usize][0], deck[1]);
        assert_eq!(hands[Seat::East as usize][0], deck[2]);
        assert_eq!(hands[Seat::North as usize][0], deck[3]);
        assert_eq!(hands[Seat::West as usize][1], deck[4]);
    }
}
