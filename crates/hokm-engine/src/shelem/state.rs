//! Shelem state machine (plan D4): deal, auction, widow exchange, discard, play.
//!
//! T3 implements the exchange, the discard as the declarer's first trick, trump from the first
//! card led, and the thirteen-trick hand over the shared trick core. T4 turns the finished hand
//! into a score, a summary, the next dealer and the 1200-point match.

use std::collections::BTreeSet;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::api::{
    Action, AuctionView, Bid, BotObservation, BotTurn, CompletedTrick, Difficulty, EngineError,
    Phase, TrickView,
};
use crate::core::card::{Card, Suit};
use crate::core::seat::{Seat, SEATS};
use crate::core::trick::{is_legal, legal_cards, PlayedCard, Trick};
use crate::rng::Rng;
use crate::shelem::deal::{self, Hands};
use crate::shelem::scoring::card_points;

/// The lowest opening bid (AC-9).
pub(super) const AUCTION_MIN: u16 = 100;
/// The highest bid, which also closes the auction immediately (AC-9, A4).
pub(super) const AUCTION_MAX: u16 = 165;
/// The ladder's step: every bid is a multiple of five (AC-9).
pub(super) const AUCTION_STEP: u16 = 5;
/// Tricks in a Shelem hand: twelve played plus the discarding declarer's first (AC-17, AC-23).
pub(super) const TRICKS_IN_HAND: u16 = 13;

/// One Shelem match: the per-hand rules state plus the protocol counter (plan D2, D4).
#[derive(Debug)]
pub struct GameState {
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
    /// Unset until the first card is led; then that suit is trump for the hand (A8).
    pub(super) trump: Option<Suit>,
    pub(super) trick: Trick,
    /// Every played card this hand, in play order. The discard is never one of them (AC-6).
    pub(super) played: Vec<PlayedCard>,
    pub(super) last_trick: Option<CompletedTrick>,
    /// Tricks won per team; the discard gives the declarer's team the first (AC-17).
    pub(super) tricks_won: [u8; 2],
    /// Card points won per team; the dropdown's five-a-trick points are derived from `tricks_won`.
    pub(super) card_points: [u16; 2],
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
            trump: None,
            trick: Trick::new(),
            played: Vec::new(),
            last_trick: None,
            tricks_won: [0, 0],
            card_points: [0, 0],
            scores: [0, 0],
        }
    }

    /// The match seed: bot decisions derive their stream from it, so a match replays exactly.
    pub fn seed(&self) -> u64 {
        self.seed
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
            Action::Discard { cards } => self.discard(cards)?,
            Action::PlayCard { card } => self.play_card(card)?,
            // Shelem has no trump call and no hand rotation until T4.
            Action::CallTrump { .. } | Action::BeginNextHand => {
                return Err(EngineError::WrongPhase)
            }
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

    // --- auction (T2) -----------------------------------------------------------------------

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

    // --- exchange and play (T3) -------------------------------------------------------------

    /// The declarer's four discards become its team's first trick: one trick and the cards' points
    /// (AC-16, AC-17). The cards themselves are dropped — no field holds them, so no view can leak
    /// them later (AC-6).
    fn discard(&mut self, cards: [Card; 4]) -> Result<(), EngineError> {
        self.expect_phase(Phase::Discard)?;
        let seat = self.current;
        let distinct: BTreeSet<Card> = cards.iter().copied().collect();
        let hand = &self.hands[seat as usize];
        if distinct.len() != cards.len() || cards.iter().any(|card| !hand.contains(card)) {
            return Err(EngineError::IllegalCard);
        }
        for card in cards {
            if let Some(index) = self.hands[seat as usize]
                .iter()
                .position(|candidate| *candidate == card)
            {
                self.hands[seat as usize].remove(index);
            }
        }

        let team = seat.team().index();
        self.tricks_won[team] = self.tricks_won[team].saturating_add(1);
        self.card_points[team] = self.card_points[team]
            .saturating_add(cards.iter().map(|card| card_points(*card)).sum());
        self.phase = Phase::Playing;
        self.current = seat;
        Ok(())
    }

    fn play_card(&mut self, card: Card) -> Result<(), EngineError> {
        self.expect_phase(Phase::Playing)?;
        let seat = self.current;
        let hand = &self.hands[seat as usize];
        if !hand.contains(&card) || !is_legal(hand, self.trick.led_suit(), card) {
            return Err(EngineError::IllegalCard);
        }

        // The first card led decides trump for the whole hand (AC-18, A8).
        if self.trump.is_none() {
            self.trump = Some(card.suit);
        }
        if let Some(index) = hand.iter().position(|held| *held == card) {
            self.hands[seat as usize].remove(index);
        }
        self.trick.play(seat, card);
        self.played.push(PlayedCard { seat, card });

        if self.trick.plays().len() == SEATS {
            self.close_trick();
        } else {
            self.current = seat.next();
        }
        Ok(())
    }

    fn close_trick(&mut self) {
        // Four cards are on the table, so a winner exists; the early return keeps this total.
        let Some(winner) = self.trick.winner(self.trump) else {
            return;
        };
        let plays: Vec<(Seat, Card)> = self
            .trick
            .plays()
            .iter()
            .map(|played| (played.seat, played.card))
            .collect();
        let points: u16 = plays.iter().map(|(_, card)| card_points(*card)).sum();
        self.last_trick = Some(CompletedTrick { plays, winner });

        let team = winner.team().index();
        self.tricks_won[team] = self.tricks_won[team].saturating_add(1);
        self.card_points[team] = self.card_points[team].saturating_add(points);
        self.trick = Trick::new();
        self.current = winner;

        // The discard plus twelve played tricks: after the thirteenth the hand is over. T4 scores
        // it; T3 stops the play here rather than inventing a summary.
        if self.total_tricks() == TRICKS_IN_HAND {
            self.phase = Phase::HandComplete;
        }
    }

    fn total_tricks(&self) -> u16 {
        self.tricks_won.iter().map(|won| u16::from(*won)).sum()
    }

    // --- views and bot decisions ------------------------------------------------------------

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

    /// The trick in progress, with the leader and led suit the core already knows (AC-18).
    pub(super) fn trick_view(&self) -> Option<TrickView> {
        Some(TrickView {
            led_by: self.trick.led_by()?,
            led_suit: self.trick.led_suit()?,
            plays: self
                .trick
                .plays()
                .iter()
                .map(|played| (played.seat, played.card))
                .collect(),
        })
    }

    /// The cards this seat may act with: the declarer's 16 while it must discard (AC-7, AC-16) and
    /// the legal follow-suit set on its turn in play (AC-18).
    pub(super) fn legal_cards(&self, seat: Seat) -> Vec<Card> {
        if seat != self.current {
            return Vec::new();
        }
        match self.phase {
            Phase::Discard => self.hands[seat as usize].clone(),
            Phase::Playing => legal_cards(&self.hands[seat as usize], self.trick.led_suit()),
            _ => Vec::new(),
        }
    }

    /// Everything a policy may see: its own hand plus public information (AC-31, plan D3). The
    /// widow and the discard have no field here, so a policy cannot read them even deliberately.
    pub fn observe(&self, seat: Seat) -> BotObservation<'_> {
        BotObservation {
            seat,
            hand: &self.hands[seat as usize],
            trick: self.trick_view(),
            played: &self.played,
            trump: self.trump,
            hand_counts: std::array::from_fn(|index| self.hands[index].len() as u8),
            tricks_won: &self.tricks_won,
            scores: self.scores,
            auction: Some(self.auction_view()),
        }
    }

    /// One bot decision for the seat on turn: a discard or a card, through the same path the UI
    /// uses (AC-19). Bidding is T10's; until then an auction turn offers no decision.
    pub fn bot_turn(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        let view = self.view(seat);
        if view.current != seat {
            return None;
        }
        let observation = self.observe(seat);
        let policy = crate::bot::for_level(level);
        let mut rng = Rng::derive(self.seed, view.seq, seat);
        let action = match view.phase {
            Phase::Discard => Action::Discard {
                cards: discard_choice(observation.hand),
            },
            Phase::Playing => Action::PlayCard {
                card: policy.choose(&observation, &view.legal, &mut rng),
            },
            _ => return None,
        };
        Some(BotTurn {
            seat,
            action,
            think_ms: crate::api::think_ms(self.seed, view.seq, seat),
            level,
        })
    }
}

/// A bot discards its four least valuable cards, lowest rank breaking ties. Public information
/// only: its own hand (AC-31).
fn discard_choice(hand: &[Card]) -> [Card; 4] {
    let mut sorted = hand.to_vec();
    sorted.sort_by_key(|card| (card_points(*card), card.rank));
    debug_assert!(
        sorted.len() >= 4,
        "a declarer holds 16 cards at the exchange"
    );
    [sorted[0], sorted[1], sorted[2], sorted[3]]
}

/// Seed when the client passes `None` (plan D4): the clock decides the dealer for this match.
fn seed_from_clock() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_nanos() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Runs the auction so South (the human) is declarer: it bids the cheapest legal value when
    /// asked and every other seat passes.
    fn south_holds_the_contract(state: &mut GameState) {
        while state.declarer.is_none() {
            if state.current == Seat::South {
                let low = state.legal_bids()[0];
                state.bid(low).expect("South's bid is legal");
            } else if state.may_pass() {
                state.pass().expect("a bot may pass");
            } else {
                let low = state.legal_bids()[0];
                state.bid(low).expect("the forced minimum");
            }
        }
        assert_eq!(state.declarer, Some(Seat::South));
    }

    #[test]
    fn ac17_the_discard_adds_one_trick_and_its_card_points_to_the_declarers_team() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        south_holds_the_contract(&mut state);
        assert_eq!(state.phase, Phase::Discard);
        assert_eq!(state.hands[Seat::South as usize].len(), 16);

        let cards: [Card; 4] = state.hands[Seat::South as usize][..4]
            .try_into()
            .expect("four cards");
        let points: u16 = cards.iter().map(|card| card_points(*card)).sum();
        state
            .act(state.seq, Action::Discard { cards })
            .expect("a legal discard");

        assert_eq!(state.tricks_won, [1, 0], "the discard is the first trick");
        assert_eq!(state.card_points, [points, 0], "its card points count too");
        assert_eq!(state.hands[Seat::South as usize].len(), 12);
        assert_eq!(state.phase, Phase::Playing);
        assert_eq!(state.current, Seat::South, "the declarer leads");
    }

    #[test]
    fn ac6_the_widow_exists_only_inside_the_state_until_the_declarer_takes_it() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        assert_eq!(state.widow.len(), 4);
        let in_hands: usize = state.hands.iter().map(Vec::len).sum();
        assert_eq!(in_hands + state.widow.len(), 52, "all 52 accounted for");
        let view = state.view(Seat::South);
        assert_eq!(
            view.hand_counts,
            [12, 12, 12, 12],
            "the widow is not a hand"
        );
        assert_eq!(view.your_hand.len(), 12);

        south_holds_the_contract(&mut state);
        assert!(state.widow.is_empty(), "the declarer took it");
        assert_eq!(state.hands[Seat::South as usize].len(), 16);
    }
}
