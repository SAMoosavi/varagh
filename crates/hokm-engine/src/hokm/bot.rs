//! Hokm's bot observation and level choice (plan D5, AC-25…AC-31).
//!
//! The observation is Hokm's own: its own hand plus public history, with no field for another hand
//! or the undealt deck. Each level's policy is chosen here; the shared card reasoning lives in
//! `bot/`.

use serde::Serialize;

use crate::api::Difficulty;
use crate::core::card::{Card, Suit};
use crate::core::seat::Seat;
use crate::core::trick::PlayedCard;
use crate::core::trick::TrickView;
use crate::rng::Rng;

/// Everything a Hokm policy may see: its own hand plus public information (plan D3, AC-31).
///
/// Private fields and built only by `GameState::observe(seat)`. It **physically cannot** hold
/// another seat's hand: no field, method or constructor takes one, and `hand` is a slice of the
/// observing seat's own cards, so a policy cannot read a hidden hand even deliberately.
#[derive(Debug, Serialize)]
pub struct Observation<'a> {
    pub(crate) seat: Seat,
    pub(crate) hand: &'a [Card],
    /// The public trick, owned because `GameState` stores the core `Trick`: one source of truth,
    /// and `None` for an empty trick.
    pub(crate) trick: Option<TrickView>,
    /// Every card played this hand, in play order — public, so void tracking needs no memory.
    pub(crate) played: &'a [PlayedCard],
    /// `None` until the hâkem calls trump; a policy must not be told a suit that is not chosen.
    pub(crate) trump: Option<Suit>,
    pub(crate) hand_counts: [u8; 4],
    pub(crate) tricks_won: &'a [u8; 2],
    pub(crate) scores: [u16; 2],
}

impl crate::bot::Sight for Observation<'_> {
    fn seat(&self) -> Seat {
        self.seat
    }

    fn hand(&self) -> &[Card] {
        self.hand
    }

    fn trick(&self) -> Option<&TrickView> {
        self.trick.as_ref()
    }

    fn played(&self) -> &[PlayedCard] {
        self.played
    }

    fn trump(&self) -> Option<Suit> {
        self.trump
    }

    fn hand_counts(&self) -> [u8; 4] {
        self.hand_counts
    }
}

/// What a Hokm bot level decides (AC-26, AC-29).
pub trait Policy {
    fn call_trump(&self, obs: &Observation<'_>, rng: &mut Rng) -> Suit;
    fn choose(&self, obs: &Observation<'_>, legal: &[Card], rng: &mut Rng) -> Card;
}

/// The policy a difficulty is played by. `Difficulty` lives in the match, so the label on screen
/// and the policy at the table cannot disagree (AC-25).
pub fn for_level(level: Difficulty) -> &'static dyn Policy {
    match level {
        Difficulty::Easy => &super::easy::Easy,
        Difficulty::Normal => &super::normal::Normal,
        Difficulty::Hard => &super::search::Hard,
    }
}
