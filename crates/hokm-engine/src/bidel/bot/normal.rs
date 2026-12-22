//! Normal: the sound-basics level (plan D6) — follow low, void the shortest suit, and hand the Q♠
//! and the hearts to somebody else whenever the trick can be lost.
//!
//! No card counting: it judges only the cards on the table and in its own hand.

use std::cmp::Reverse;

use crate::core::card::Card;
use crate::rng::Rng;

use super::risk::{gift, give_away, risk, QUEEN_OF_SPADES};
use super::{any_card, is_leading, wins_with, Observation, Policy};
use crate::bot::{strength, suit_lengths};

pub struct Normal;

impl Policy for Normal {
    /// The three cards most likely to take a penalty, given to the seat on our left (plan D6).
    fn pass(&self, obs: &Observation<'_>, _rng: &mut Rng) -> [Card; 3] {
        give_away(obs.hand)
    }

    fn play(&self, obs: &Observation<'_>, legal: &[Card], _rng: &mut Rng) -> Card {
        self.pick(obs, legal)
            .unwrap_or_else(|| any_card(obs, legal))
    }
}

impl Normal {
    fn pick(&self, obs: &Observation<'_>, legal: &[Card]) -> Option<Card> {
        if is_leading(obs) {
            return lead(obs, legal);
        }
        best_duck(obs, legal).or_else(|| force_win(obs, legal))
    }
}

/// The card that hands the winner the most, from the cards that cannot win as the table stands: the
/// hearts and the Q♠ leave our hand onto somebody else's trick (plan D6).
pub(crate) fn best_duck(obs: &Observation<'_>, legal: &[Card]) -> Option<Card> {
    legal
        .iter()
        .copied()
        .filter(|card| !wins_with(obs, *card))
        .max_by_key(|card| (gift(obs, *card), strength(*card), *card))
}

/// Every legal card wins: take the trick as cheaply as it can be taken, and with the highest rank,
/// so the low cards stay for ducking later.
pub(crate) fn force_win(obs: &Observation<'_>, legal: &[Card]) -> Option<Card> {
    legal
        .iter()
        .copied()
        .min_by_key(|card| (risk(obs, *card), Reverse(strength(*card)), *card))
}

/// Lead the lowest card of the shortest suit — the suit to run out of — and never the Q♠, which is
/// the one lead that can hand us thirteen points (plan D6).
pub(crate) fn lead(obs: &Observation<'_>, legal: &[Card]) -> Option<Card> {
    let lengths = suit_lengths(obs.hand);
    legal
        .iter()
        .copied()
        .filter(|card| *card != QUEEN_OF_SPADES)
        .min_by_key(|card| (lengths[card.suit as usize], strength(*card), *card))
        .or_else(|| legal.first().copied())
}
