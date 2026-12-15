//! Easy: a random legal card, with half an eye on the Q♠ (plan D6).
//!
//! Weak by design: it keeps no plan and wins only what random play wins. The one rule it has is the
//! coin-flip refusal to win a trick with the Queen of spades — the penalty a beginner notices first.

use crate::core::card::Card;
use crate::rng::Rng;

use super::risk::QUEEN_OF_SPADES;
use super::{any_card, wins_with, Observation, Policy};

/// Zero-sized: the policy is "any legal card, or three random cards", plus one coin flip.
pub struct Easy;

impl Policy for Easy {
    fn pass(&self, obs: &Observation<'_>, rng: &mut Rng) -> [Card; 3] {
        let mut hand = obs.hand.to_vec();
        // Fisher–Yates on the derived stream, so the three given away are as random as the play and
        // still a pure function of `(seed, seq, seat)`.
        for index in (1..hand.len()).rev() {
            let swap = rng.below(index as u64 + 1) as usize;
            hand.swap(index, swap);
        }
        debug_assert!(hand.len() >= 3, "a seat holds thirteen cards while passing");
        [hand[0], hand[1], hand[2]]
    }

    fn play(&self, obs: &Observation<'_>, legal: &[Card], rng: &mut Rng) -> Card {
        let pick = legal
            .get(rng.below(legal.len() as u64) as usize)
            .copied()
            .unwrap_or_else(|| any_card(obs, legal));
        // Half the time it notices that the Q♠ would take the trick, and picks anything else; the
        // other half it plays the grab anyway (plan D6).
        if pick == QUEEN_OF_SPADES && wins_with(obs, pick) && rng.below(2) == 0 {
            let others: Vec<Card> = legal
                .iter()
                .copied()
                .filter(|card| !(*card == QUEEN_OF_SPADES && wins_with(obs, *card)))
                .collect();
            if let Some(other) = others.get(rng.below(others.len() as u64) as usize) {
                return *other;
            }
        }
        pick
    }
}
