//! Shelem rules on top of `core` (plan D1, D4).
//!
//! T3 completes the hand: widow exchange, the discard as the declarer's first trick, trump from the
//! first card led, and thirteen tricks over the shared core (AC-6…AC-23). T4 adds scoring, the
//! summary, rotation and the 1200-point match; T10 the bidding bots.

pub mod deal;
pub mod scoring;
pub mod state;
pub mod view;

pub use state::GameState;
