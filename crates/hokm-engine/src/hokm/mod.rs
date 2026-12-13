//! Hokm rules on top of `core`: deal, trump call, kot scoring, hâkem rotation, phases.

pub mod deal;
pub mod scoring;
pub mod state;
pub mod view;

pub use state::{GameState, TRICKS_TO_WIN_HAND};
