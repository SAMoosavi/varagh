//! Shelem rules on top of `core` (plan D1, D4).
//!
//! T4 completes the game: scoring (the bid is a floor, a slam pays 330), the full hand summary,
//! dealer rotation and the 1200-point match (AC-21…AC-28). T10 adds the bidding bots.

pub mod bot;
pub mod deal;
pub mod scoring;
pub mod state;
pub mod view;

pub(crate) use state::AUCTION_MIN;
pub use state::{Action, GameState, Phase};
pub use view::{AuctionView, Bid, HandSummary, ShelemHand, View};

use crate::core::seat::Seat;

/// The local human's seat in Shelem (plan D4): the game owns its own constant.
pub const LOCAL: Seat = Seat::South;

/// First team to this many points wins a Shelem match (AC-27, AC-11): one constant for the whole
/// game, no in-app setting.
pub const MATCH_TARGET: u16 = 1200;
