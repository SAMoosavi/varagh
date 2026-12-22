//! The one estimator the three Bidel levels share (plan D6): what a card is worth in penalties.
//!
//! A trick pays its winner one point per heart on it and thirteen for the Q♠ (AC-10), so a card is
//! judged by two questions: would it win the trick, and what would the trick cost whoever wins it.
//! Levels differ in which of these they can answer — easy sees neither, normal sees the table, hard
//! counts the cards still out.

use crate::bidel::scoring::card_points;
use crate::core::card::{Card, Rank, Suit};
use crate::core::seat::SEATS;
use crate::core::trick::CompletedTrick;

use super::{wins_with, Observation};
use crate::bot::strength;

/// The Queen of spades: 13 points, half a hand's penalties in one card (AC-10).
pub(crate) const QUEEN_OF_SPADES: Card = Card::new(Rank::Queen, Suit::Spades);

/// The penalty the trick on the table would cost its winner, `card` included.
fn trick_penalty(obs: &Observation<'_>, card: Card) -> u16 {
    let played: u16 = obs.trick.as_ref().map_or(0, |view| {
        view.plays
            .iter()
            .map(|(_, played)| card_points(*played))
            .sum()
    });
    played.saturating_add(card_points(card))
}

/// What the card costs us: nothing unless it wins, then the whole trick's penalty.
pub(crate) fn risk(obs: &Observation<'_>, card: Card) -> u16 {
    if wins_with(obs, card) {
        trick_penalty(obs, card)
    } else {
        0
    }
}

/// What the card hands to somebody else: the trick's penalty, when the card cannot win it.
pub(crate) fn gift(obs: &Observation<'_>, card: Card) -> u16 {
    if wins_with(obs, card) {
        0
    } else {
        trick_penalty(obs, card)
    }
}

/// How likely a held card is to take a penalty, for the pass: the Q♠ first, then a high heart, then
/// a high spade in a short suit, which is the card most likely to be forced to win (plan D6).
fn danger(hand: &[Card], card: Card) -> u16 {
    if card == QUEEN_OF_SPADES {
        return 200;
    }
    if card.suit == Suit::Hearts {
        return 100 + u16::from(strength(card));
    }
    let spades = hand.iter().filter(|held| held.suit == Suit::Spades).count();
    if card.suit == Suit::Spades && spades <= 3 {
        u16::from(strength(card))
    } else {
        0
    }
}

/// The three cards to give away: the ones most likely to take a penalty. The pass sends them to the
/// seat on our left, which in Bidel is an opponent, so the risk leaves the hand with them (AC-4).
pub(crate) fn give_away(hand: &[Card]) -> [Card; 3] {
    let mut sorted = hand.to_vec();
    // Danger first; the card itself breaks ties, so the answer is a pure function of the hand.
    sorted.sort_by_key(|card| {
        (
            std::cmp::Reverse(danger(hand, *card)),
            std::cmp::Reverse(*card),
        )
    });
    debug_assert!(
        sorted.len() >= 3,
        "a seat holds thirteen cards while passing"
    );
    [sorted[0], sorted[1], sorted[2]]
}

/// Raw penalty points each seat has taken so far this hand, before the moon rule: what the hard
/// level reads to chase its own moon or block somebody else's (AC-11).
pub(crate) fn hand_penalties(tricks: &[CompletedTrick]) -> [u16; SEATS] {
    let mut points = [0u16; SEATS];
    for trick in tricks {
        let gained: u16 = trick.plays.iter().map(|(_, card)| card_points(*card)).sum();
        points[trick.winner as usize] = points[trick.winner as usize].saturating_add(gained);
    }
    points
}
