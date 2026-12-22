//! Hard: 24 deterministic samples of the unseen cards, the opponent's best reply and our next
//! capture averaged, as in the Chogan reference.

use crate::core::card::Card;
use crate::pasur::rules::LegalMove;
use crate::rng::Rng;

use super::{
    any_move, best_gain, gain_of, lowest, points_of, unit, unseen, Gain, Observation, Policy,
};

/// Determinizations per candidate move.
const SAMPLES: usize = 24;

pub struct Hard;

impl Policy for Hard {
    fn play(&self, obs: &Observation<'_>, legal: &[LegalMove], rng: &mut Rng) -> LegalMove {
        if legal.is_empty() {
            return any_move(obs, legal);
        }
        let pool = unseen(obs);
        let opponent_cards = usize::from(obs.opponent_hand_len);
        let sur_on = obs.deck_len > 0;
        let mut best: Option<&LegalMove> = None;
        let mut best_v = -1e9_f64;

        for m in legal {
            let mine: Vec<Card> = obs
                .hand
                .iter()
                .copied()
                .filter(|card| *card != m.card)
                .collect();
            let table: Vec<Card> = if !m.take.is_empty() {
                obs.table
                    .iter()
                    .copied()
                    .filter(|card| !m.take.contains(card))
                    .collect()
            } else {
                let mut put = obs.table.to_vec();
                put.push(m.card);
                put
            };
            let mut base = if !m.take.is_empty() {
                gain_of(obs.table, m.card, &m.take, sur_on)
            } else {
                -(points_of(std::slice::from_ref(&m.card)) * 0.9
                    + if m.card.suit == crate::core::card::Suit::Clubs {
                        0.4
                    } else {
                        0.0
                    })
            };
            if crate::pasur::rules::is_jack(m.card) && (m.take.is_empty() || m.take.len() < 3) {
                base -= 1.2;
            }

            let mut total = 0.0;
            for _ in 0..SAMPLES {
                let mut remaining = pool.clone();
                let mut hand = Vec::with_capacity(opponent_cards);
                for _ in 0..opponent_cards {
                    if remaining.is_empty() {
                        break;
                    }
                    let index = rng.below(remaining.len() as u64) as usize;
                    hand.push(remaining.remove(index));
                }
                let reply = if hand.is_empty() {
                    Gain::none()
                } else {
                    best_gain(&table, &hand, sur_on)
                };
                let after = if reply.card.is_some() {
                    table
                        .iter()
                        .copied()
                        .filter(|card| !reply.set.contains(card))
                        .collect()
                } else if let Some(low) = lowest(&hand) {
                    let mut put = table.clone();
                    put.push(low);
                    put
                } else {
                    table.clone()
                };
                let mine_next = if mine.is_empty() {
                    0.0
                } else {
                    best_gain(&after, &mine, sur_on).value
                };
                total += -reply.value + 0.7 * mine_next;
            }

            let v = base + total / SAMPLES as f64 + unit(rng) * 0.01;
            if v > best_v {
                best_v = v;
                best = Some(m);
            }
        }
        best.cloned().unwrap_or_else(|| any_move(obs, legal))
    }
}
