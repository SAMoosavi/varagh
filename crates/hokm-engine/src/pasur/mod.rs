//! Pasur: two-seat capture with no trick, no trump and no team (spec decision 7, plan D4).
//!
//! The match is first to 62: deal scores accumulate (clubs majority 7, 10♦ 3, 2♣ 2, each ace 1,
//! each jack 1, each sur 5); a deal races to clear the table, and a level match plays another deal.

pub mod bot;
pub mod deal;
pub mod rules;
pub mod scoring;
pub mod state;
pub mod view;

pub use rules::{LegalMove, NoSur};
pub use scoring::DealScore;
pub use state::{Action, GameState, Phase};
pub use view::{DealSummary, LastAction, View};

/// Seats at a Pasur table: the game owns its two-seat index space (plan D4, AC-8).
pub const SEATS: usize = 2;

/// The local human's seat in Pasur: seat 0, the player who starts deal 1 (spec decision 7).
pub const LOCAL: u8 = 0;

/// First seat to this many points wins a Pasur match (spec decision 7): one module-local constant.
pub const MATCH_TARGET: u16 = 62;
