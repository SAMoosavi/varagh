//! Hard: the most selective bidder (AC-30).

use crate::core::card::Card;
use crate::rng::Rng;

use super::bid::{aim, cheapest, cover, own, partner_leads};
use super::{Observation, Policy};

/// The level is the most selective bidder: it opens only on a hand clearly above a team's share
/// (43), one bid point per estimate point, and supports a partner's contract only with a hand
/// strong enough to stand behind it. Selectivity is accuracy — the estimate is the same one the
/// other levels use, so what differs is the judgement around it.
pub struct Hard;

impl Policy for Hard {
    fn choose(&self, obs: &Observation<'_>, legal: &[Card], rng: &mut Rng) -> Card {
        crate::bot::search::choose(obs, legal, rng)
    }

    fn bid(
        &self,
        obs: &Observation<'_>,
        legal: &[u16],
        may_pass: bool,
        _rng: &mut Rng,
    ) -> Option<u16> {
        if !may_pass {
            return cheapest(legal);
        }
        let auction = obs.auction.as_ref()?;
        let estimate = own(obs);
        if partner_leads(auction, obs.seat) && estimate < 50 {
            return None;
        }
        aim(estimate, 46, 1).and_then(|goal| cover(legal, goal))
    }
}
