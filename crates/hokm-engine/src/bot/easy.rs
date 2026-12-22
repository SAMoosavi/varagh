//! Easy's card choice: uniformly random among the legal cards (AC-29, assumption A8).

use crate::core::card::Card;
use crate::rng::Rng;

use super::{any_card, Sight};

pub(crate) fn choose<O: Sight + ?Sized>(obs: &O, legal: &[Card], rng: &mut Rng) -> Card {
    legal
        .get(rng.below(legal.len() as u64) as usize)
        .copied()
        .unwrap_or_else(|| any_card(obs, legal))
}
