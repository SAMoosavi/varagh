//! Shelem state machine (plan D4).
//!
//! T2 implements the deal and the auction: 12 cards each, a four-card widow, and the AC-9 ladder
//! with the forced opening bid when the first three seats pass. T3 adds the discard (the team's
//! first trick) and play, T4 scoring, rotation and the target.

use std::time::{SystemTime, UNIX_EPOCH};

use crate::api::{Action, AuctionView, Bid, Difficulty, EngineError, Phase};
use crate::core::card::Card;
use crate::core::seat::{Seat, SEATS};
use crate::rng::Rng;
use crate::shelem::deal::{self, Hands};

/// The lowest opening bid (AC-9).
pub(super) const AUCTION_MIN: u16 = 100;
/// The highest bid, which also closes the auction immediately (AC-9, A4).
pub(super) const AUCTION_MAX: u16 = 165;
/// The ladder's step: every bid is a multiple of five (AC-9).
pub(super) const AUCTION_STEP: u16 = 5;

/// One Shelem match: the per-hand rules state plus the protocol counter (plan D2, D4).
#[derive(Debug)]
pub struct GameState {
    // Read by the bot decisions and the next hand's deal (T10, T4); the seed is what makes a
    // match replayable, so it is kept even while T2 alone does not read it back.
    #[allow(dead_code)]
    pub(super) seed: u64,
    pub(super) difficulty: Difficulty,
    pub(super) target: u16,
    pub(super) seq: u32,
    pub(super) phase: Phase,
    pub(super) hand_no: u16,
    pub(super) dealer: Seat,
    pub(super) current: Seat,
    pub(super) hands: Hands,
    /// The four cards nobody has seen until the declarer takes them (AC-5, AC-6).
    pub(super) widow: Vec<Card>,
    /// Each seat's last value offered, for display only (AC-8). Finality is `passed` (AC-10).
    pub(super) bids: [Option<u16>; SEATS],
    /// A pass is final: that seat is never asked again (AC-10).
    pub(super) passed: [bool; SEATS],
    /// The best bid so far and its holder; the view's one source for the auction (AC-8, AC-11).
    pub(super) best: Option<Bid>,
    pub(super) declarer: Option<Seat>,
    pub(super) tricks_won: [u8; 2],
    pub(super) scores: [u16; 2],
}

impl GameState {
    /// Starts a match at its first auction: the dealer is seeded, the deal is the same for the same
    /// seed, and the auction opens with the dealer's next seat (A2).
    pub fn new_match(seed: Option<u64>, difficulty: Difficulty) -> Self {
        let seed = seed.unwrap_or_else(seed_from_clock);
        let dealer = Seat::ALL[Rng::new(seed).below(Seat::ALL.len() as u64) as usize];
        Self::with_dealer(seed, difficulty, crate::SHELEM_MATCH_TARGET, dealer, 1)
    }

    fn with_dealer(
        seed: u64,
        difficulty: Difficulty,
        target: u16,
        dealer: Seat,
        hand_no: u16,
    ) -> Self {
        let (hands, widow) = deal::deal(seed, hand_no, dealer);
        Self {
            seed,
            difficulty,
            target,
            seq: 0,
            phase: Phase::Auction,
            hand_no,
            dealer,
            current: dealer.next(),
            hands,
            widow,
            bids: [None; SEATS],
            passed: [false; SEATS],
            best: None,
            declarer: None,
            tricks_won: [0, 0],
            scores: [0, 0],
        }
    }

    /// Applies one action. Every check runs before any mutation, so `Err` leaves the state alone
    /// (plan D2); the refused action's `seq` stays current and the board does not move.
    pub fn act(&mut self, seq: u32, action: Action) -> Result<(), EngineError> {
        if seq != self.seq {
            return Err(EngineError::StaleSeq);
        }
        match action {
            Action::Bid { amount } => {
                self.expect_phase(Phase::Auction)?;
                self.bid(amount)?;
            }
            Action::Pass => {
                self.expect_phase(Phase::Auction)?;
                self.pass()?;
            }
            // T3 implements the exchange and play; until then those actions have no phase to land
            // in, and saying so truthfully beats a fake state change.
            Action::CallTrump { .. }
            | Action::Discard { .. }
            | Action::PlayCard { .. }
            | Action::BeginNextHand => return Err(EngineError::WrongPhase),
        }
        self.seq = self.seq.wrapping_add(1);
        Ok(())
    }

    fn expect_phase(&self, phase: Phase) -> Result<(), EngineError> {
        if self.phase == phase {
            Ok(())
        } else {
            Err(EngineError::WrongPhase)
        }
    }

    fn bid(&mut self, amount: u16) -> Result<(), EngineError> {
        if !self.legal_bids().contains(&amount) {
            return Err(EngineError::IllegalBid);
        }
        self.bids[self.current as usize] = Some(amount);
        self.best = Some(Bid {
            seat: self.current,
            amount,
        });
        // 165 ends the auction at once, and so does a bid no other seat is left to raise: with three
        // passes on the table, a fourth seat's forced opening bid is uncontested (AC-11, AC-12).
        if amount >= AUCTION_MAX
            || self.passed.iter().filter(|passed| **passed).count() >= SEATS - 1
        {
            self.close_auction();
        } else {
            self.advance();
        }
        Ok(())
    }

    fn pass(&mut self) -> Result<(), EngineError> {
        // The fourth pass with no bid is not a pass: that seat must open at the minimum (AC-12).
        if !self.may_pass() {
            return Err(EngineError::IllegalBid);
        }
        self.passed[self.current as usize] = true;
        // Three passes close the auction only once there is a bid to award; with no bid yet, the
        // one seat that has not passed is forced to open at the minimum (AC-12).
        if self.best.is_some() && self.passed.iter().filter(|passed| **passed).count() >= SEATS - 1
        {
            self.close_auction();
        } else {
            self.advance();
        }
        Ok(())
    }

    /// The opening ladder, or the raises strictly above the best bid (AC-9).
    pub(super) fn legal_bids(&self) -> Vec<u16> {
        let low = self
            .best
            .map_or(AUCTION_MIN, |best| best.amount.saturating_add(AUCTION_STEP));
        (low..=AUCTION_MAX).step_by(AUCTION_STEP as usize).collect()
    }

    /// False only for the fourth seat when the three before it passed with no bid (AC-12).
    pub(super) fn may_pass(&self) -> bool {
        !(self.best.is_none() && self.passed.iter().filter(|passed| **passed).count() == SEATS - 1)
    }

    /// The next seat that has not passed (AC-10). There is always one: the auction closes on the
    /// third pass, so at most three seats are out (AC-13).
    fn advance(&mut self) {
        let mut seat = self.current.next();
        while self.passed[seat as usize] {
            seat = seat.next();
        }
        self.current = seat;
    }

    /// Names the declarer and hands it the widow, 16 cards, in the exchange phase (AC-11, AC-16).
    ///
    /// The auction cannot close without a bid — the fourth pass with no bid is refused — so the
    /// `expect` states an invariant, not a hope.
    fn close_auction(&mut self) {
        let best = self.best.expect("the auction closes only after a bid");
        self.declarer = Some(best.seat);
        self.phase = Phase::Discard;
        self.current = best.seat;
        let widow = std::mem::take(&mut self.widow);
        self.hands[best.seat as usize].extend(widow);
    }

    /// The public auction for the wire (AC-8, AC-12). Before the close it carries the complete legal
    /// set and whether Pass is available; after it, the winning bid and the declarer, with no seat
    /// left to bid.
    pub(super) fn auction_view(&self) -> AuctionView {
        let open = self.phase == Phase::Auction;
        AuctionView {
            high: self.best,
            bids: self.bids,
            passed: self.passed,
            legal_bids: if open { self.legal_bids() } else { Vec::new() },
            may_pass: open && self.may_pass(),
            declarer: self.declarer,
        }
    }
}

/// Seed when the client passes `None` (plan D4): the clock decides the dealer for this match.
fn seed_from_clock() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_nanos() as u64)
}
