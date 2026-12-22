//! Hokm rules on top of `core`: deal, trump call, kot scoring, hâkem rotation, phases.

use crate::core::seat::Seat;

pub mod bot;
pub mod deal;
mod easy;
mod hard;
mod normal;
pub mod scoring;
mod search;
pub mod sim;
pub mod state;
pub mod view;

pub use scoring::Kot;
pub use state::{Action, GameState, Phase, TRICKS_TO_WIN_HAND};
pub use view::{HandSummary, View};

/// First team to this many points wins a Hokm match (AC-24): one constant for the whole game.
pub const MATCH_TARGET: u8 = 7;

/// The local human's seat in Hokm (plan D4): the game owns its own constant.
pub const LOCAL: Seat = Seat::South;
