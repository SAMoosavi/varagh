//! The 52-card deck and a seeded shuffle (plan D4).
//!
//! Shuffle = descending Fisher–Yates over a fixed 52-slot array: every seed produces a valid
//! permutation (a swap never duplicates or loses a card), and the same seed produces the same
//! order on every machine (AC-28).

use crate::core::card::{Card, Rank, Suit};
use crate::rng::Rng;

pub const DECK_SIZE: usize = 52;

/// A complete deck. `full()` is the canonical order: suit-major, each suit ascending Two…Ace.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Deck {
    cards: [Card; DECK_SIZE],
}

impl Deck {
    pub fn full() -> Self {
        let mut cards = [Card::new(Rank::Two, Suit::Clubs); DECK_SIZE];
        let mut next = 0;
        for suit in Suit::ALL {
            for rank in Rank::ALL {
                cards[next] = Card::new(rank, suit);
                next += 1;
            }
        }
        Self { cards }
    }

    pub fn shuffled(rng: &mut Rng) -> Self {
        let mut deck = Self::full();
        for i in (1..DECK_SIZE).rev() {
            let j = rng.below(i as u64 + 1) as usize;
            deck.cards.swap(i, j);
        }
        deck
    }

    pub fn cards(&self) -> &[Card; DECK_SIZE] {
        &self.cards
    }

    /// Hands the deal out card by card, in shuffled order.
    pub fn into_cards(self) -> [Card; DECK_SIZE] {
        self.cards
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_deck_is_every_card_exactly_once() {
        let deck = Deck::full();
        let mut seen = std::collections::BTreeSet::new();
        for card in deck.cards() {
            assert!(seen.insert((card.suit, card.rank)), "{card} duplicated");
        }
        assert_eq!(seen.len(), DECK_SIZE);
        for suit in Suit::ALL {
            assert_eq!(
                deck.cards().iter().filter(|card| card.suit == suit).count(),
                13,
                "{suit} must hold all thirteen ranks"
            );
        }
        assert_eq!(deck.cards()[0], Card::new(Rank::Two, Suit::Clubs));
        assert_eq!(
            deck.cards()[DECK_SIZE - 1],
            Card::new(Rank::Ace, Suit::Spades)
        );
    }

    #[test]
    fn shuffled_deck_keeps_all_52_cards() {
        let mut rng = Rng::new(1);
        let mut shuffled = *Deck::shuffled(&mut rng).cards();
        let mut full = *Deck::full().cards();
        shuffled.sort_unstable();
        full.sort_unstable();
        assert_eq!(shuffled, full, "same 52 cards, different order");
    }

    #[test]
    fn shuffle_moves_cards_around() {
        let mut rng = Rng::new(2);
        assert_ne!(*Deck::shuffled(&mut rng).cards(), *Deck::full().cards());
    }
}
