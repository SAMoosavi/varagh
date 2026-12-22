//! Easy: half the time any legal move, otherwise the reference's heuristic without sur risk.

use crate::pasur::rules::LegalMove;
use crate::rng::Rng;

use super::{any_move, choose_by_eval, Observation, Policy};

pub struct Easy;

impl Policy for Easy {
    fn play(&self, obs: &Observation<'_>, legal: &[LegalMove], rng: &mut Rng) -> LegalMove {
        if rng.below(2) == 0 {
            let index = rng.below(legal.len() as u64) as usize;
            return legal
                .get(index)
                .cloned()
                .unwrap_or_else(|| any_move(obs, legal));
        }
        choose_by_eval(obs, legal, false, rng)
    }
}
