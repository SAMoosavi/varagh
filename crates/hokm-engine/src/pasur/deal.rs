//! The Pasur deal (Chogan reference): a shuffled 52-card deck, four non-jack table cards with
//! every jack returned under the deck, then six waves of four cards each.

use crate::core::card::{Card, Rank};
use crate::core::deck::Deck;
use crate::pasur::SEATS;
use crate::rng::Rng;

/// Cards in each hand at the start of a wave.
pub const HAND_SIZE: usize = 4;
/// Cards dealt to the table before play.
pub const TABLE_SIZE: usize = 4;

/// The shuffled deck for deal `hand_no` of a match seeded with `seed`.
pub fn deck_for(seed: u64, hand_no: u16) -> Vec<Card> {
    let seed = seed ^ (hand_no as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    Deck::shuffled(&mut Rng::new(seed)).into_cards().to_vec()
}

/// One deal's opening state: eight dealt cards in four-card hands, four table cards and the rest
/// of the deck.
#[derive(Debug)]
pub struct Deal {
    pub deck: Vec<Card>,
    pub table: Vec<Card>,
    pub hands: [Vec<Card>; SEATS],
}

/// A fresh deal for the given starter.
///
/// Cards are drawn from the top (the end of the shuffled vector). A jack drawn for the table goes
/// back to the bottom of the deck (`insert(0)`), so no jack starts on the table; without that the
/// starter would capture the whole table with it immediately.
pub fn new_deal(seed: u64, hand_no: u16, first: u8) -> Deal {
    let mut deck = deck_for(seed, hand_no);
    let mut table = Vec::with_capacity(TABLE_SIZE);
    while table.len() < TABLE_SIZE {
        let Some(card) = deck.pop() else {
            break;
        };
        if card.rank == Rank::Jack {
            deck.insert(0, card);
        } else {
            table.push(card);
        }
    }
    let mut hands: [Vec<Card>; SEATS] = std::array::from_fn(|_| Vec::with_capacity(HAND_SIZE));
    deal4(&mut deck, &mut hands, first);
    Deal { deck, table, hands }
}

/// Deals four cards to each seat, alternating from `first`; called at the deal and after every
/// wave whose last card empties both hands while the deck still has cards.
pub fn deal4(deck: &mut Vec<Card>, hands: &mut [Vec<Card>; SEATS], first: u8) {
    for _ in 0..HAND_SIZE {
        if let Some(card) = deck.pop() {
            hands[usize::from(first) % SEATS].push(card);
        }
        if let Some(card) = deck.pop() {
            hands[usize::from(1 - first) % SEATS].push(card);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn a_deal_returns_every_jack_to_the_bottom_and_keeps_the_table_jack_free() {
        for seed in [0, 1, 7, 42, u64::MAX] {
            let deal = new_deal(seed, 1, 0);
            assert_eq!(deal.table.len(), TABLE_SIZE, "seed {seed}");
            assert!(
                deal.table.iter().all(|card| card.rank != Rank::Jack),
                "seed {seed}: no jack on the opening table"
            );
            assert_eq!(deal.deck.len(), 52 - TABLE_SIZE - 2 * HAND_SIZE);
            assert_eq!(deal.hands[0].len(), HAND_SIZE);
            assert_eq!(deal.hands[1].len(), HAND_SIZE);
            let mut seen = BTreeSet::new();
            for card in deal
                .table
                .iter()
                .chain(deal.hands.iter().flatten())
                .chain(deal.deck.iter())
            {
                assert!(
                    seen.insert((card.rank, card.suit)),
                    "seed {seed}: {card} twice"
                );
            }
            assert_eq!(seen.len(), 52, "seed {seed}: every card is somewhere");
        }
    }

    #[test]
    fn the_same_seed_and_deal_number_deal_the_same_cards() {
        let a = new_deal(7, 1, 0);
        let b = new_deal(7, 1, 0);
        assert_eq!(a.table, b.table);
        assert_eq!(a.hands, b.hands);
        assert_eq!(a.deck, b.deck);
        let c = new_deal(8, 1, 0);
        assert_ne!(a.table, c.table);
        let d = new_deal(7, 2, 0);
        assert_ne!(a.table, d.table);
    }

    #[test]
    fn a_jack_drawn_for_the_table_sits_at_the_bottom_of_the_deck() {
        // Find a deal whose opening table draw meets a jack: it must land at deck index 0.
        for seed in 0..200u64 {
            let mut deck = deck_for(seed, 1);
            let mut table = Vec::new();
            let mut returned = false;
            while table.len() < TABLE_SIZE {
                let card = deck.pop().expect("deck");
                if card.rank == Rank::Jack {
                    deck.insert(0, card);
                    returned = true;
                } else {
                    table.push(card);
                }
            }
            if returned {
                let deal = new_deal(seed, 1, 0);
                assert_eq!(deal.table, table);
                assert_eq!(
                    deal.deck[0].rank,
                    Rank::Jack,
                    "seed {seed}: the last returned jack sits at the bottom of the deck"
                );
                let mut seen = BTreeSet::new();
                for card in deal
                    .table
                    .iter()
                    .chain(deal.hands.iter().flatten())
                    .chain(deal.deck.iter())
                {
                    assert!(seen.insert(*card), "seed {seed}: {card} twice");
                }
                assert_eq!(seen.len(), 52, "seed {seed}: every card is somewhere");
                return;
            }
        }
        panic!("no seed in 0..200 returned a jack to the table draw");
    }

    #[test]
    fn deal4_alternates_from_the_first_player() {
        let mut deck = deck_for(7, 1);
        let mut hands = [Vec::new(), Vec::new()];
        deal4(&mut deck, &mut hands, 1);
        let original = deck_for(7, 1);
        // Pop order from the end of the shuffled deck: 1, 0, 1, 0, ...
        assert_eq!(hands[1][0], original[original.len() - 1]);
        assert_eq!(hands[0][0], original[original.len() - 2]);
        assert_eq!(hands[1][1], original[original.len() - 3]);
        assert_eq!(hands[0][1], original[original.len() - 4]);
        assert_eq!(hands[0].len(), HAND_SIZE);
        assert_eq!(hands[1].len(), HAND_SIZE);
        assert_eq!(deck.len(), 52 - 2 * HAND_SIZE);
    }
}
