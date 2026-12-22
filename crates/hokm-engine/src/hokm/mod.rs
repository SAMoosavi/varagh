//! Hokm rules on top of `core`: deal, trump call, kot scoring, hâkem rotation, phases.

use crate::core::seat::Seat;

pub mod deal;
pub mod scoring;
pub mod state;
pub mod view;

pub use state::{GameState, TRICKS_TO_WIN_HAND};
pub use view::View;

/// The local human's seat in Hokm (plan D4): the game owns its own constant.
pub const LOCAL: Seat = Seat::South;
