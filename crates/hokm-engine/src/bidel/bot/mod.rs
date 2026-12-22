//! Bidel bots at three levels (plan D6, AC-15).
//!
//! The same seam as the team games: a `Difficulty` picks a zero-sized `&'static dyn Policy`, a
//! policy sees only its own hand and the public table, and its RNG is *derived* from
//! `(seed, seq, seat)` rather than advanced — so polling `bot_turn` twice returns the same move.
//!
//! A Bidel decision is one of two shapes: three cards to give away while `Phase::Passing`, or one
//! card from the engine's `legal` list in play. Levels differ in judgement only, and every level
//! answers from the engine's own offer, so a refusal is impossible by construction (AC-15).

use crate::api::Difficulty;
use crate::core::card::Card;
use crate::core::seat::Seat;
use crate::core::trick::Trick;
use crate::core::trick::{CompletedTrick, TrickView};
use crate::rng::Rng;

mod easy;
mod hard;
mod normal;
mod risk;

pub use easy::Easy;
pub use hard::Hard;
pub use normal::Normal;

pub trait Policy {
    /// The three cards to give away while passing: distinct cards of `obs.hand` (AC-4).
    fn pass(&self, obs: &Observation<'_>, rng: &mut Rng) -> [Card; 3];
    /// One card from `legal`, the engine's complete offer (AC-6).
    fn play(&self, obs: &Observation<'_>, legal: &[Card], rng: &mut Rng) -> Card;
}

/// The policy a difficulty is played by. `Difficulty` lives in the match, so the label on screen and
/// the policy at the table cannot disagree (AC-15).
pub fn for_level(level: Difficulty) -> &'static dyn Policy {
    match level {
        Difficulty::Easy => &Easy,
        Difficulty::Normal => &Normal,
        Difficulty::Hard => &Hard,
    }
}

/// Everything a Bidel policy may see: its own hand and the public table (AC-15).
///
/// The three other hands have no field here, so a policy cannot read one even deliberately. There is
/// no trump, no auction and no team score in this game; the completed tricks are the whole public
/// history, which is what lets the hard level count without remembering anything between decisions.
pub struct Observation<'a> {
    pub(crate) seat: Seat,
    pub(crate) hand: &'a [Card],
    /// Every completed trick of this hand, in play order.
    pub(crate) tricks: &'a [CompletedTrick],
    /// The trick in progress; `None` before the first card lands.
    pub(crate) trick: Option<TrickView>,
}

// --- Card reasoning shared by the levels ------------------------------------------------------

/// True while this seat opens the trick: `trick` is `None` until the first card lands.
pub(crate) fn is_leading(obs: &Observation<'_>) -> bool {
    obs.trick
        .as_ref()
        .is_none_or(|trick| trick.plays.is_empty())
}

/// The current trick as the core `Trick`, so a policy reuses the engine's resolution instead of
/// re-deriving "highest of the led suit" (AC-9).
pub(crate) fn trick_in_play(obs: &Observation<'_>) -> Trick {
    let mut trick = Trick::new();
    if let Some(view) = &obs.trick {
        for (seat, card) in &view.plays {
            trick.play(*seat, *card);
        }
    }
    trick
}

/// Would this card take the trick if played now? Only asked before the card is committed.
pub(crate) fn wins_with(obs: &Observation<'_>, card: Card) -> bool {
    let mut trick = trick_in_play(obs);
    trick.play(obs.seat, card);
    trick.winner(None) == Some(obs.seat)
}

/// Last resort so no level has a panicking path: a seat on turn always holds a legal card (AC-6), so
/// this fallback is unreachable in play.
pub(crate) fn any_card(obs: &Observation<'_>, legal: &[Card]) -> Card {
    legal
        .first()
        .or_else(|| obs.hand.first())
        .copied()
        .unwrap_or(Card::new(
            crate::core::card::Rank::Two,
            crate::core::card::Suit::Clubs,
        ))
}
