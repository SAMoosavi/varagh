//! Normal: the sound-basics level (AC-29) — follow suit, win a trick cheaply, keep trumps for a
//! ruff, lead high from a short suit. No card counting: it only looks at what is on the table and
//! in its own hand.

use crate::api::BotObservation;
use crate::core::card::{Card, Suit};
use crate::rng::Rng;

use super::{
    any_card, cheapness, current_winner, is_leading, lowest, shortest_suit_highest, suit_lengths,
    top_strength, wins_with, BotPolicy,
};

pub struct Normal;

impl BotPolicy for Normal {
    /// Trump is the longest suit; on five cards length is the reliable signal (hard adds quality).
    fn call_trump(&self, obs: &BotObservation<'_>, _rng: &mut Rng) -> Suit {
        let lengths = suit_lengths(obs.hand);
        Suit::ALL
            .into_iter()
            .max_by_key(|suit| {
                (
                    lengths[*suit as usize],
                    top_strength(obs.hand, *suit),
                    // Suit order breaks an exact tie deterministically.
                    std::cmp::Reverse(*suit as u8),
                )
            })
            .unwrap_or(Suit::Clubs)
    }

    fn choose(&self, obs: &BotObservation<'_>, legal: &[Card], _rng: &mut Rng) -> Card {
        self.pick(obs, legal)
            .unwrap_or_else(|| any_card(obs, legal))
    }
}

impl Normal {
    fn pick(&self, obs: &BotObservation<'_>, legal: &[Card]) -> Option<Card> {
        let trump = obs.trump;
        if is_leading(obs) {
            return lead(obs, legal, trump);
        }
        // The partner already has the trick: do not overtake it, shed the cheapest card instead.
        if current_winner(obs).is_some_and(|winner| winner.team() == obs.seat.team()) {
            return lowest(legal, trump);
        }
        // Opponents hold the trick: take it with the cheapest card that wins — a low card of the
        // led suit before a trump — so trumps stay for a ruff.
        legal
            .iter()
            .copied()
            .filter(|card| wins_with(obs, *card))
            .min_by_key(|card| cheapness(*card, trump))
            .or_else(|| lowest(legal, trump))
    }
}

fn lead(obs: &BotObservation<'_>, legal: &[Card], trump: Option<Suit>) -> Option<Card> {
    // Keeping the suit short is the point: trump falls through only when nothing else is left.
    let side_suit: Vec<Card> = legal
        .iter()
        .copied()
        .filter(|card| Some(card.suit) != trump)
        .collect();
    let candidates = if side_suit.is_empty() {
        legal
    } else {
        &side_suit
    };
    shortest_suit_highest(obs, candidates)
}
