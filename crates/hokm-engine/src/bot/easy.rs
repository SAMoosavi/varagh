//! Easy: uniformly random among the legal cards (AC-29, assumption A8). Weak by design — it never
//! follows a plan and wins only what random play wins.

use crate::api::BotObservation;
use crate::core::card::{Card, Suit};
use crate::rng::Rng;

use super::{any_card, BotPolicy};

/// Zero-sized: the policy is "pick a legal card at random", including the trump call.
pub struct Easy;

impl BotPolicy for Easy {
    fn call_trump(&self, _obs: &BotObservation<'_>, rng: &mut Rng) -> Suit {
        Suit::ALL[rng.below(Suit::ALL.len() as u64) as usize]
    }

    fn choose(&self, obs: &BotObservation<'_>, legal: &[Card], rng: &mut Rng) -> Card {
        legal
            .get(rng.below(legal.len() as u64) as usize)
            .copied()
            .unwrap_or_else(|| any_card(obs, legal))
    }
}
