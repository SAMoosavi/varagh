//! Shelem's bot observation and level policies (plan D5, AC-29…AC-33).

use serde::Serialize;

use crate::api::Difficulty;
use crate::core::card::{Card, Suit};
use crate::core::seat::Seat;
use crate::core::trick::PlayedCard;
use crate::core::trick::TrickView;
use crate::rng::Rng;
use crate::shelem::view::AuctionView;

mod bid;
mod easy;
mod hard;
mod normal;
mod strength;

pub use easy::Easy;
pub use hard::Hard;
pub use normal::Normal;

/// Everything a Shelem policy may see: its own hand and public history (AC-31).
///
/// The widow and another seat's hand have no field here, so a policy cannot read one even
/// deliberately. The auction is the public state of the current hand.
#[derive(Debug, Serialize)]
pub struct Observation<'a> {
    pub(crate) seat: Seat,
    pub(crate) hand: &'a [Card],
    pub(crate) trick: Option<TrickView>,
    pub(crate) played: &'a [PlayedCard],
    pub(crate) trump: Option<Suit>,
    pub(crate) hand_counts: [u8; 4],
    pub(crate) tricks_won: &'a [u8; 2],
    pub(crate) scores: [u16; 2],
    pub(crate) auction: Option<AuctionView>,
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

pub trait Policy {
    /// The bid this hand is worth, or `None` to pass (AC-29). `legal` is the engine's complete
    /// offer and `may_pass` its ruling, so a level chooses among offered values and never derives
    /// one (AC-9, AC-12).
    fn bid(
        &self,
        obs: &Observation<'_>,
        legal: &[u16],
        may_pass: bool,
        rng: &mut Rng,
    ) -> Option<u16>;
    fn choose(&self, obs: &Observation<'_>, legal: &[Card], rng: &mut Rng) -> Card;
}

/// The policy a difficulty is played by. `Difficulty` lives in the match, so the label on screen
/// and the policy at the table cannot disagree (AC-25).
pub fn for_level(level: Difficulty) -> &'static dyn Policy {
    match level {
        Difficulty::Easy => &Easy,
        Difficulty::Normal => &Normal,
        Difficulty::Hard => &Hard,
    }
}
