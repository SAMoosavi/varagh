//! Easy: uniformly random among the legal cards (AC-29, assumption A8). Weak by design — it never
//! follows a plan and wins only what random play wins. It bids the same way: a coin to enter the
//! auction, then any legal value, so its contracts are as random as its play.

use crate::api::BotObservation;
use crate::core::card::{Card, Suit};
use crate::rng::Rng;

use super::{
    any_card,
    bid::{aim, cheapest, cover, own, partner_leads},
    BotPolicy,
};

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

    /// The same randomness, one layer up: the hand is valued with up to eight points of noise, so
    /// easy opens on hands a careful player would pass and passes on hands it should take, then
    /// gives up a third of the time for no reason. Its contracts are as unpredictable as its play.
    fn bid(
        &self,
        obs: &BotObservation<'_>,
        legal: &[u16],
        may_pass: bool,
        rng: &mut Rng,
    ) -> Option<u16> {
        if !may_pass {
            return cheapest(legal);
        }
        let auction = obs.auction.as_ref()?;
        if partner_leads(auction, obs.seat) || rng.below(3) == 0 {
            return None;
        }
        let noisy = own(obs).saturating_add(rng.below(9) as u16);
        aim(noisy, 30, 1).and_then(|goal| cover(legal, goal))
    }
}
