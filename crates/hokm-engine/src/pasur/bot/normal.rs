//! Normal: the reference's heuristic with sur risk — avoid leaving a table the opponent can clear.

use crate::pasur::rules::LegalMove;
use crate::rng::Rng;

use super::{choose_by_eval, Observation, Policy};

pub struct Normal;

impl Policy for Normal {
    fn play(&self, obs: &Observation<'_>, legal: &[LegalMove], rng: &mut Rng) -> LegalMove {
        choose_by_eval(obs, legal, true, rng)
    }
}
