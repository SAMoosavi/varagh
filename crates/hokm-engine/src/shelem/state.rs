//! Shelem state machine: the opening auction state only (T1; plan D4).
//!
//! T1 deliberately implements no rule. A match starts at a seeded dealer's next seat, in `auction`,
//! with the full opening ladder legal; nothing else exists yet. T2 replaces the opening view with a
//! real deal and auction, T3 the widow exchange, the discard and play, T4 scoring and the target.

use std::time::{SystemTime, UNIX_EPOCH};

use crate::api::{Action, AuctionView, Difficulty, EngineError, Phase};
use crate::core::card::Card;
use crate::core::seat::{Seat, SEATS};
use crate::rng::Rng;

/// The lowest opening bid (AC-9).
pub(super) const AUCTION_MIN: u16 = 100;
/// The highest bid, which also closes the auction immediately (AC-9, A4).
pub(super) const AUCTION_MAX: u16 = 165;
/// The ladder's step: every bid is a multiple of five (AC-9).
pub(super) const AUCTION_STEP: u16 = 5;

/// One Shelem match: the per-hand rules state plus the protocol counter (plan D2).
#[derive(Debug)]
pub struct GameState {
    pub(super) difficulty: Difficulty,
    pub(super) target: u16,
    pub(super) seq: u32,
    pub(super) phase: Phase,
    pub(super) hand_no: u16,
    pub(super) dealer: Seat,
    pub(super) current: Seat,
    pub(super) hands: [Vec<Card>; SEATS],
    pub(super) tricks_won: [u8; 2],
    pub(super) scores: [u16; 2],
}

impl GameState {
    /// Starts a match at its opening auction. The first dealer is seeded, so a seed replays the
    /// same match; `None` takes the clock once. T2 deals the first hand from the same seed.
    pub fn new_match(seed: Option<u64>, difficulty: Difficulty) -> Self {
        let seed = seed.unwrap_or_else(seed_from_clock);
        let dealer = Seat::ALL[Rng::new(seed).below(Seat::ALL.len() as u64) as usize];
        Self {
            difficulty,
            target: crate::SHELEM_MATCH_TARGET,
            seq: 0,
            phase: Phase::Auction,
            hand_no: 1,
            dealer,
            // The auction starts at the dealer's next seat, anticlockwise (plan D4).
            current: dealer.next(),
            hands: std::array::from_fn(|_| Vec::new()),
            tricks_won: [0, 0],
            scores: [0, 0],
        }
    }

    /// Applies one action. Every check runs before any mutation, so `Err` changes nothing and the
    /// opening state cannot move (plan D2).
    ///
    /// No rule exists yet: T2 implements the auction, so a `bid` or a `pass` is refused with the
    /// typed `IllegalBid` a real auction will also use. T3 implements the exchange and play, so a
    /// `discard` or a card is `WrongPhase` here. Refusing is deliberate — a fake auction would lie
    /// to the fixture and the board.
    pub fn act(&mut self, seq: u32, action: Action) -> Result<(), EngineError> {
        if seq != self.seq {
            return Err(EngineError::StaleSeq);
        }
        match action {
            Action::Bid { .. } | Action::Pass => Err(EngineError::IllegalBid),
            Action::CallTrump { .. }
            | Action::Discard { .. }
            | Action::PlayCard { .. }
            | Action::BeginNextHand => Err(EngineError::WrongPhase),
        }
    }
}

/// The opening auction: nobody has bid or passed, so the whole ladder is legal and the declarer is
/// unknown (AC-9, AC-12). T2 makes this the per-turn legal set; the ladder itself is already exact.
pub(super) fn opening_auction() -> AuctionView {
    AuctionView {
        high: None,
        bids: [None; SEATS],
        passed: [false; SEATS],
        legal_bids: (AUCTION_MIN..=AUCTION_MAX)
            .step_by(AUCTION_STEP as usize)
            .collect(),
        may_pass: true,
        declarer: None,
    }
}

/// Seed when the client passes `None` (plan D4): the clock decides the dealer for this match.
fn seed_from_clock() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_nanos() as u64)
}
