//! The counting half of hard: voids, unseen higher cards, unseen trumps, and the leads those
//! unlock. Everything is rebuilt from the public history on every decision, so it stays stateless.
//!
//! On its own this was measured at +0.9% over normal (20 000 games), which is why `search::Hard`
//! supersedes it as the level: the count is the rollout policy and the trump call, and the search
//! is what makes "hard" measurably harder.

use crate::core::card::{Card, Suit};
use crate::core::seat::Seat;

use super::{
    cheapness, current_winner, is_leading, lowest, name_trump, shortest_suit_highest, strength,
    suit_lengths, wins_with, Sight,
};

/// `voids[seat][suit]`: that seat played off-suit when `suit` was led, so it cannot follow it.
pub(crate) type Voids = [[bool; 4]; 4];

/// The counting policy: hard's sample-free half. `search::Hard` uses it for the trump call and as
/// the rollout policy, which is why it is a plain struct here and not a `BotPolicy` itself.
pub(crate) struct Counter;

impl Counter {
    pub(crate) fn call_trump<O: Sight + ?Sized>(&self, obs: &O) -> Suit {
        let lengths = suit_lengths(obs.hand());
        Suit::ALL
            .into_iter()
            .max_by_key(|suit| {
                let quality: u16 = obs
                    .hand()
                    .iter()
                    .filter(|card| card.suit == *suit)
                    .map(|card| u16::from(strength(*card)))
                    .sum();
                (
                    lengths[*suit as usize],
                    quality,
                    std::cmp::Reverse(*suit as u8),
                )
            })
            .unwrap_or(Suit::Clubs)
    }

    /// `None` only when the seat holds no legal card, which cannot happen in play (AC-23).
    pub(crate) fn choose<O: Sight + ?Sized>(&self, obs: &O, legal: &[Card]) -> Option<Card> {
        self.pick(obs, legal)
    }

    fn pick<O: Sight + ?Sized>(&self, obs: &O, legal: &[Card]) -> Option<Card> {
        let trump = obs.trump();
        // The declarer's opening lead names the trump (AC-19), so it is a suit choice, not a trick.
        if trump.is_none() {
            return name_trump(obs, legal);
        }
        if is_leading(obs) {
            return lead(obs, legal, &voids(obs), trumps_unseen(obs));
        }
        // The partner holds the trick: do not overtake it, shed the cheapest card.
        if current_winner(obs).is_some_and(|winner| winner.team() == obs.seat().team()) {
            return lowest(legal, trump);
        }
        // Opponents hold it: take it with the cheapest winning card, a low card before a trump.
        legal
            .iter()
            .copied()
            .filter(|card| wins_with(obs, *card))
            .min_by_key(|card| cheapness(*card, trump))
            .or_else(|| lowest(legal, trump))
    }
}

fn lead<O: Sight + ?Sized>(obs: &O, legal: &[Card], voids: &Voids, unseen: u8) -> Option<Card> {
    let trump = obs.trump();
    // 1. Cash a boss nobody can ruff: only a trump could take it from us.
    if let Some(card) = legal
        .iter()
        .copied()
        .filter(|card| unseen_higher(obs, *card) == 0)
        .filter(|card| !ruffable(obs, voids, unseen, card.suit))
        .max_by_key(|card| strength(*card))
    {
        return Some(card);
    }
    // 2. Or open the partner's void: the partner ruffs and the trick stays in the team.
    if let Some(card) = partner_ruff(obs, legal, voids, unseen) {
        return Some(card);
    }
    // 3. Otherwise normal's lead: high from a short suit, to win it and run out of it.
    let side: Vec<Card> = legal
        .iter()
        .copied()
        .filter(|card| Some(card.suit) != trump)
        .collect();
    let pool = if side.is_empty() { legal } else { &side };
    shortest_suit_highest(obs, pool)
}

/// A low card of a suit the partner has shown out of, while trumps are still unseen.
fn partner_ruff<O: Sight + ?Sized>(
    obs: &O,
    legal: &[Card],
    voids: &Voids,
    unseen: u8,
) -> Option<Card> {
    if unseen == 0 {
        return None;
    }
    let partner = obs.seat().partner();
    legal
        .iter()
        .copied()
        .filter(|card| Some(card.suit) != obs.trump())
        .filter(|card| voids[partner as usize][card.suit as usize])
        .min_by_key(|card| strength(*card))
}

/// Cards of `card`'s suit that still beat it and are not in our own hand or already played.
fn unseen_higher<O: Sight + ?Sized>(obs: &O, card: Card) -> u8 {
    let played_higher = obs
        .played()
        .iter()
        .filter(|played| played.card.suit == card.suit && played.card.rank > card.rank)
        .count() as u8;
    let ours_higher = obs
        .hand()
        .iter()
        .filter(|held| held.suit == card.suit && held.rank > card.rank)
        .count() as u8;
    (12 - strength(card))
        .saturating_sub(played_higher)
        .saturating_sub(ours_higher)
}

/// Could an opponent take a trick of `suit` with a trump?
fn ruffable<O: Sight + ?Sized>(obs: &O, voids: &Voids, unseen: u8, suit: Suit) -> bool {
    Some(suit) != obs.trump()
        && unseen > 0
        && Seat::ALL
            .into_iter()
            .filter(|seat| seat.team() != obs.seat().team())
            .any(|seat| voids[seat as usize][suit as usize])
}

/// `voids[seat][suit]` from the public history: a seat that played off-suit could not follow.
pub(crate) fn voids<O: Sight + ?Sized>(obs: &O) -> Voids {
    let mut voids = [[false; 4]; 4];
    for trick in obs.played().chunks(4) {
        let Some(led) = trick.first() else {
            continue;
        };
        for played in &trick[1..] {
            if played.card.suit != led.card.suit {
                voids[played.seat as usize][led.card.suit as usize] = true;
            }
        }
    }
    voids
}

/// Trumps not in our hand and not yet played.
fn trumps_unseen<O: Sight + ?Sized>(obs: &O) -> u8 {
    let own = obs
        .hand()
        .iter()
        .filter(|card| Some(card.suit) == obs.trump())
        .count() as u8;
    let played = obs
        .played()
        .iter()
        .filter(|played| Some(played.card.suit) == obs.trump())
        .count() as u8;
    13u8.saturating_sub(own).saturating_sub(played)
}
