//! Hard: the counting trump call plus the one-hand lookahead over sampled deals (AC-27, plan D5).

use crate::core::card::{Card, Suit};
use crate::rng::Rng;

use super::bot::{Observation, Policy};
use super::hard::Counter;

pub struct Hard;

impl Policy for Hard {
    fn call_trump(&self, obs: &Observation<'_>, _rng: &mut Rng) -> Suit {
        // The trump call is made on five cards, before any card is public: there is nothing to
        // sample. Length plus the high cards held is the best available signal.
        Counter.call_trump(obs)
    }

    fn choose(&self, obs: &Observation<'_>, legal: &[Card], rng: &mut Rng) -> Card {
        crate::bot::search::choose(obs, legal, rng)
    }
}
