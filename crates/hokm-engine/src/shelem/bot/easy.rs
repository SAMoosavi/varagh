//! Easy: uniformly random card play and noisy bidding (AC-29, assumption A8).

use crate::core::card::Card;
use crate::rng::Rng;

use super::bid::{aim, cheapest, cover, own, partner_leads};
use super::{Observation, Policy};

/// Zero-sized: the policy is "pick a legal card at random", with the same randomness one layer up.
pub struct Easy;

impl Policy for Easy {
    fn choose(&self, obs: &Observation<'_>, legal: &[Card], rng: &mut Rng) -> Card {
        crate::bot::easy::choose(obs, legal, rng)
    }

    /// The hand is valued with up to eight points of noise, so easy opens on hands a careful
    /// player would pass and passes on hands it should take, then gives up a third of the time for
    /// no reason. Its contracts are as unpredictable as its play.
    fn bid(
        &self,
        obs: &Observation<'_>,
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
