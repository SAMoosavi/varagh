//! Easy: uniformly random among the legal cards and the four trumps (AC-29, assumption A8).

use crate::core::card::{Card, Suit};
use crate::rng::Rng;

use super::bot::{Observation, Policy};

/// Zero-sized: the policy is "pick a legal card at random", including the trump call.
pub struct Easy;

impl Policy for Easy {
    fn call_trump(&self, _obs: &Observation<'_>, rng: &mut Rng) -> Suit {
        Suit::ALL[rng.below(Suit::ALL.len() as u64) as usize]
    }

    fn choose(&self, obs: &Observation<'_>, legal: &[Card], rng: &mut Rng) -> Card {
        crate::bot::easy::choose(obs, legal, rng)
    }
}
