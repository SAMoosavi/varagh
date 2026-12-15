//! Rules engine. `core` holds trick-taking cells with no game knowledge; `hokm`, `shelem` and
//! `bidel` hold each game's rules built on them. `api` is the wire contract.

pub mod api;
pub mod bidel;
pub mod bot;
pub mod core;
pub mod games;
pub mod hokm;
pub mod rng;
pub mod shelem;

/// First team to this many points wins a Hokm match (AC-24).
pub const MATCH_TARGET: u8 = 7;

/// First team to this many points wins a Shelem match (AC-27): one constant, no in-app setting.
pub const SHELEM_MATCH_TARGET: u16 = 1200;

/// The hand that takes any seat to this many penalty points is scored and ends a Bidel match: one
/// constant for the whole game, no in-app setting (spec, Match end).
pub const BIDEL_MATCH_TARGET: u16 = 100;
