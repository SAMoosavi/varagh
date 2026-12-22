//! Hokm's seeded bot-strength simulation (AC-26…AC-29, plan D4/D5).
//!
//! Every seat is a bot. Each deal is played twice with the two levels swapped between the sides,
//! so the cards and the hâkem favour each level once and cancel; what is left is the policy.

use crate::api::{Difficulty, Phase};
use crate::core::card::Card;
use crate::core::seat::Seat;
use crate::hokm::deal;
use crate::hokm::state::{Action, GameState, TRICKS_TO_WIN_HAND};

/// FNV-1a 64: the deal fingerprint, stable across platforms and versions.
const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

/// One pairing's table row.
pub struct Row {
    pub name: String,
    pub games: u64,
    /// Wins by level: `[first named, second named]`.
    pub wins: [u64; 2],
    pub illegal: u64,
    pub deal_hash: u64,
}

/// Plays every deal twice with the two levels on opposite sides.
pub fn play_pairing(seed: u64, deals: u64, first: Difficulty, second: Difficulty) -> Row {
    let mut wins = [0u64; 2];
    let mut illegal = 0u64;
    let mut hash = FNV_OFFSET;
    for index in 0..deals {
        let deal_seed = seed.wrapping_add(index);
        // The same deal twice, sides swapped: a deal that favours a seat favours each level once.
        for levels in [[first, second], [second, first]] {
            let (winner, bad) = play_hand(deal_seed, levels);
            illegal += bad;
            if let Some(team) = winner {
                wins[usize::from(levels[team] == second)] += 1;
            }
        }
        hash = hash_deal(hash, deal_seed);
    }
    Row {
        name: format!("{}:{}", label(first), label(second)),
        games: deals.saturating_mul(2),
        wins,
        illegal,
        deal_hash: hash,
    }
}

/// Plays one hand with the seats on each team driven by their level; returns the winning team and
/// how many decisions the engine rejected (a policy bug, so the count must stay 0 — AC-26).
fn play_hand(deal_seed: u64, levels: [Difficulty; 2]) -> (Option<usize>, u64) {
    // The match-level difficulty is a label only; each decision is passed its own seat's level.
    let mut state = GameState::new_match(Some(deal_seed), levels[0]);
    let mut illegal = 0;
    loop {
        let view = state.view(Seat::South);
        match view.phase {
            Phase::TrumpCall | Phase::Playing => {
                let seat = view.current;
                let Some(turn) = state.bot_turn(seat, levels[seat.team().index()]) else {
                    illegal += 1; // no decision offered on a seat that is on turn
                    break;
                };
                let action =
                    Action::try_from(turn.action).expect("a Hokm bot returns a Hokm action");
                if state.act(view.seq, action).is_err() {
                    illegal += 1;
                    break;
                }
            }
            // One deal = one hand; the next hand belongs to a different deal. Hokm never enters the
            // Shelem or Bidel phases (the other sims are T10 and T7), but the shared enum can.
            Phase::HandComplete | Phase::MatchComplete => break,
            Phase::Auction | Phase::Passing | Phase::Discard => break,
        }
    }
    let view = state.view(Seat::South);
    let winner = view
        .tricks_won
        .iter()
        .position(|tricks| *tricks >= TRICKS_TO_WIN_HAND);
    (winner, illegal)
}

fn label(level: Difficulty) -> &'static str {
    match level {
        Difficulty::Easy => "easy",
        Difficulty::Normal => "normal",
        Difficulty::Hard => "hard",
    }
}

/// The deal fingerprint: the shuffled deck for the seed.
pub fn hash_deal(hash: u64, deal_seed: u64) -> u64 {
    let mut hash = hash;
    for Card { rank, suit } in deal::deck_for(deal_seed, 1) {
        for byte in [rank as u8, suit as u8] {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(FNV_PRIME);
        }
    }
    hash
}
