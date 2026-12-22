//! Normal: sound-basics card play and bidding (AC-29).

use crate::core::card::Card;
use crate::rng::Rng;

use super::bid::{aim, cheapest, cover, own, partner_leads};
use super::{Observation, Policy};

pub struct Normal;

impl Policy for Normal {
    fn choose(&self, obs: &Observation<'_>, legal: &[Card], _rng: &mut Rng) -> Card {
        crate::bot::normal::choose(obs, legal)
    }

    /// Enter at 100 once the hand alone is worth a little over a team's share, then one bid point
    /// per estimate point above that (plan D8). The partner's own contract is left alone.
    fn bid(
        &self,
        obs: &Observation<'_>,
        legal: &[u16],
        may_pass: bool,
        _rng: &mut Rng,
    ) -> Option<u16> {
        // AC-12: the forced opener has no pass to give, whatever its hand says.
        if !may_pass {
            return cheapest(legal);
        }
        let auction = obs.auction.as_ref()?;
        if partner_leads(auction, obs.seat) {
            return None;
        }
        aim(own(obs), 42, 1).and_then(|goal| cover(legal, goal))
    }
}
