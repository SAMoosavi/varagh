//! Hard: normal's judgement plus the count and the moon (plan D6).
//!
//! Two things normal cannot see. The count: which cards are gone, so a led-suit card that nothing can
//! beat is not a duck after all, and a suit an opponent has shown out of is a trap to lead, because a
//! void seat throws the Q♠ or a heart onto the trick the leader usually wins. The moon: how the
//! hand's penalties stand, so a moon already close is chased or blocked instead of ignored (AC-11).

use std::cmp::Reverse;

use crate::core::card::Card;
use crate::core::seat::{Seat, SEATS};
use crate::rng::Rng;

use super::normal::{best_duck, force_win, lead as normal_lead};
use super::risk::{give_away, hand_penalties, risk, QUEEN_OF_SPADES};
use super::{any_card, is_leading, wins_with, Observation, Policy};
use crate::bot::strength;

/// Tricks after which a one-seat penalty pile is a moon still worth chasing or blocking.
const MOON_WINDOW: usize = 8;

pub struct Hard;

impl Policy for Hard {
    /// The same three cards normal gives away: the pass is a risk judgement, not a counting one.
    fn pass(&self, obs: &Observation<'_>, _rng: &mut Rng) -> [Card; 3] {
        give_away(obs.hand)
    }

    fn play(&self, obs: &Observation<'_>, legal: &[Card], _rng: &mut Rng) -> Card {
        self.pick(obs, legal)
            .unwrap_or_else(|| any_card(obs, legal))
    }
}

impl Hard {
    fn pick(&self, obs: &Observation<'_>, legal: &[Card]) -> Option<Card> {
        if is_leading(obs) {
            return self.lead(obs, legal);
        }
        // One seat holds every penalty of this hand and the hand is late: the moon is close, and the
        // move is the same whether it is ours to keep or theirs to break — take the penalty trick.
        if moon_close(obs) {
            if let Some(card) = take_penalty(obs, legal) {
                return Some(card);
            }
        }
        self.duck(obs, legal).or_else(|| force_win(obs, legal))
    }

    /// Normal's duck, with the count: a card of the led suit that no unseen card beats will win the
    /// trick after all, so it is not a duck — an off-suit card, or one a higher card still covers, is.
    fn duck(&self, obs: &Observation<'_>, legal: &[Card]) -> Option<Card> {
        let counted = self.cannot_win(obs, legal);
        best_duck(obs, &counted).or_else(|| best_duck(obs, legal))
    }

    /// The legal cards the count says cannot win this trick: off-suit cards never can, a card of the
    /// led suit is already beaten when a higher one is on the table, and one that is not loses while
    /// a higher card of that suit is still out. Playing last, nothing later can change the trick.
    fn cannot_win(&self, obs: &Observation<'_>, legal: &[Card]) -> Vec<Card> {
        let plays = obs.trick.as_ref().map_or(&[][..], |view| &view.plays);
        let Some((_, first)) = plays.first() else {
            return legal.to_vec();
        };
        let led = first.suit;
        let best = plays
            .iter()
            .filter(|(_, card)| card.suit == led)
            .map(|(_, card)| card.rank)
            .max();
        let last = plays.len() + 1 == SEATS;
        legal
            .iter()
            .copied()
            .filter(|card| {
                card.suit != led
                    || best.is_some_and(|best| best > card.rank)
                    || (!last && higher_unseen(obs, *card) > 0)
            })
            .collect()
    }

    /// Normal's lead, minus the suits an opponent has shown out of (the count), and opening the card
    /// the count says is most likely to be beaten: the one with the most unseen cards above it. Never
    /// the Q♠, unless it is the last card in hand.
    fn lead(&self, obs: &Observation<'_>, legal: &[Card]) -> Option<Card> {
        let voids = voids(obs);
        let safe: Vec<Card> = legal
            .iter()
            .copied()
            .filter(|card| {
                !Seat::ALL
                    .into_iter()
                    .filter(|seat| *seat != obs.seat)
                    .any(|seat| voids[seat as usize][card.suit as usize])
            })
            .collect();
        let pool = if safe.is_empty() { legal } else { &safe };
        pool.iter()
            .copied()
            .filter(|card| *card != QUEEN_OF_SPADES)
            .max_by_key(|card| (higher_unseen(obs, *card), Reverse(strength(*card)), *card))
            .or_else(|| normal_lead(obs, legal))
    }
}

/// The cheapest card that wins a trick carrying a penalty, when there is one to take.
fn take_penalty(obs: &Observation<'_>, legal: &[Card]) -> Option<Card> {
    legal
        .iter()
        .copied()
        .filter(|card| wins_with(obs, *card) && risk(obs, *card) > 0)
        .min_by_key(|card| (risk(obs, *card), Reverse(strength(*card)), *card))
}

/// True once one seat has taken every penalty of this hand so far, late enough for the moon to be
/// still reachable: taking all 26 gives that seat 0 and the other three 26 (AC-11).
fn moon_close(obs: &Observation<'_>) -> bool {
    if obs.tricks.len() < MOON_WINDOW {
        return false;
    }
    let points = hand_penalties(obs.tricks);
    let total: u16 = points.iter().sum();
    total > 0 && points.iter().filter(|taken| **taken == total).count() == 1
}

/// `voids[seat][suit]`: that seat discarded when `suit` was led, so it cannot follow it.
type Voids = [[bool; 4]; 4];

fn voids(obs: &Observation<'_>) -> Voids {
    let mut voids: Voids = [[false; 4]; 4];
    for trick in obs.tricks {
        mark(&mut voids, &trick.plays);
    }
    if let Some(view) = &obs.trick {
        mark(&mut voids, &view.plays);
    }
    voids
}

fn mark(voids: &mut Voids, plays: &[(Seat, Card)]) {
    let Some((_, led)) = plays.first() else {
        return;
    };
    for (seat, card) in &plays[1..] {
        if card.suit != led.suit {
            voids[*seat as usize][led.suit as usize] = true;
        }
    }
}

/// Cards of `card`'s suit that beat it and are neither in our hand nor already played.
fn higher_unseen(obs: &Observation<'_>, card: Card) -> u8 {
    let played = obs
        .tricks
        .iter()
        .flat_map(|trick| trick.plays.iter())
        .chain(obs.trick.iter().flat_map(|view| view.plays.iter()))
        .filter(|(_, seen)| seen.suit == card.suit && seen.rank > card.rank)
        .count() as u8;
    let ours = obs
        .hand
        .iter()
        .filter(|held| held.suit == card.suit && held.rank > card.rank)
        .count() as u8;
    (12 - strength(card))
        .saturating_sub(played)
        .saturating_sub(ours)
}
