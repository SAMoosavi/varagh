//! Bidel rules on top of `core` (plan D1): four seats playing for themselves, no teams, no trump.
//!
//! T1 builds the module, the deal and the atomic four-way pass (AC-2…AC-4); T2 the card play and the
//! trick (AC-5…AC-9); T3 the scoring and the 100-point match (AC-10…AC-13).

pub mod bot;
pub mod deal;
pub mod passing;
pub mod play;
pub mod scoring;
pub mod state;
pub mod view;

pub use passing::PassDirection;
pub use state::{Action, GameState, Phase};
pub use view::{BidelHand, HandSummary, View};

use crate::core::seat::Seat;

/// The local human's seat in Bidel (plan D4): the game owns its own constant.
pub const LOCAL: Seat = Seat::South;

/// The hand that takes any seat to this many penalty points is scored and ends a Bidel match: one
/// constant for the whole game, no in-app setting (spec, Match end, AC-11).
pub const MATCH_TARGET: u16 = 100;
