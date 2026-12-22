//! Rules engine. `core` holds trick-taking cells with no game knowledge; `hokm`, `shelem` and
//! `bidel` hold each game's rules built on them. `api` is the wire contract.

pub mod api;
pub mod bidel;
pub mod bot;
pub mod core;
pub mod games;
pub mod hokm;
pub mod pasur;
pub mod rng;
pub mod shelem;
