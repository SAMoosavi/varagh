//! Normal: the sound-basics level (AC-29) — follow suit, win a trick cheaply, keep trumps for a
//! ruff, lead high from a short suit.

use crate::core::card::{Card, Suit};
use crate::rng::Rng;

use super::bot::{Observation, Policy};

pub struct Normal;

impl Policy for Normal {
    /// Trump is the longest suit; on five cards length is the reliable signal.
    fn call_trump(&self, obs: &Observation<'_>, _rng: &mut Rng) -> Suit {
        crate::bot::normal::call_trump(obs)
    }

    fn choose(&self, obs: &Observation<'_>, legal: &[Card], _rng: &mut Rng) -> Card {
        crate::bot::normal::choose(obs, legal)
    }
}
