//! Shelem rules on top of `core` (plan D1, D4).
//!
//! T1 lands the module and its opening state only: a match can be started and asked for its view,
//! and no rule pretends to be implemented. T2 adds the deal and the auction, T3 the widow exchange,
//! the discard (the team's first trick) and play, T4 scoring, rotation and the 1200 target.

pub mod state;
pub mod view;

pub use state::GameState;
