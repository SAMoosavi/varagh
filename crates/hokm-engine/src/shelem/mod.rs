//! Shelem rules on top of `core` (plan D1, D4).
//!
//! T2 implements the deal and the auction, including the forced opening bid when the first three
//! seats pass (AC-5, AC-8…AC-13). T3 adds the widow exchange, the discard (the team's first trick)
//! and play, T4 scoring, rotation and the 1200 target.

pub mod deal;
pub mod state;
pub mod view;

pub use state::GameState;
