//! Hokm rules engine. `core` holds trick-taking cells with no Hokm knowledge;
//! `hokm` holds the Hokm rules built on them. `api` is the wire contract.

pub mod api;
pub mod bot;
pub mod core;
pub mod hokm;
pub mod rng;

/// First team to this many points wins the match (AC-24).
pub const MATCH_TARGET: u8 = 7;
