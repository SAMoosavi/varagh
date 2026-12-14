//! Bidel rules on top of `core` (plan D1): four seats playing for themselves, no teams, no trump.
//!
//! T1 builds the module, the deal and the atomic four-way pass (AC-2…AC-4). Play is T2, scoring and
//! the 100-point match are T3.

pub mod deal;
pub mod passing;
pub mod state;
pub mod view;

pub use state::GameState;
