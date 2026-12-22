//! Shelem state machine (plan D4): deal, auction, widow exchange, discard, play.
//!
//! T4 completes the game: the finished hand becomes a score and a full summary, the dealer rotates,
//! and the hand that reaches 1200 ends the match (AC-21…AC-27).

use std::collections::BTreeSet;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::api::{BotTurn, CompletedTrick, Difficulty, EngineError, HandSummary, Phase, TrickView};
use crate::core::card::{Card, Suit};
use crate::core::seat::{Seat, Team, SEATS};
use crate::core::trick::{is_legal, legal_cards, PlayedCard, Trick};
use crate::rng::Rng;
use crate::shelem::bot::Observation;
use crate::shelem::deal::{self, Hands};
use crate::shelem::scoring::{self, card_points};
use crate::shelem::view::{AuctionView, Bid, ShelemHand};

/// The lowest opening bid (AC-9).
pub(crate) const AUCTION_MIN: u16 = 100;
/// The highest bid, which also closes the auction immediately (AC-9, A4).
pub(super) const AUCTION_MAX: u16 = 165;
/// The ladder's step: every bid is a multiple of five (AC-9).
pub(crate) const AUCTION_STEP: u16 = 5;
/// Tricks in a Shelem hand: twelve played plus the discarding declarer's first (AC-17, AC-23).
pub(super) const TRICKS_IN_HAND: u16 = 13;

/// One Shelem move, tagged by its type (plan D1, T5a): the seat on turn is derived from state.
///
/// `Discard`'s fixed four-card array is the wire's guarantee that 3 or 5 cards cannot be expressed
/// at all (AC-16); the type belongs to Shelem, not to the shared envelope.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    Bid { amount: u16 },
    Pass,
    Discard { cards: [Card; 4] },
    PlayCard { card: Card },
    BeginNextHand,
}

impl From<Action> for crate::api::Action {
    fn from(action: Action) -> Self {
        match action {
            Action::Bid { amount } => Self::Bid { amount },
            Action::Pass => Self::Pass,
            Action::Discard { cards } => Self::Discard { cards },
            Action::PlayCard { card } => Self::PlayCard { card },
            Action::BeginNextHand => Self::BeginNextHand,
        }
    }
}

impl TryFrom<crate::api::Action> for Action {
    type Error = EngineError;

    fn try_from(action: crate::api::Action) -> Result<Self, Self::Error> {
        match action {
            crate::api::Action::Bid { amount } => Ok(Self::Bid { amount }),
            crate::api::Action::Pass => Ok(Self::Pass),
            crate::api::Action::Discard { cards } => Ok(Self::Discard { cards }),
            crate::api::Action::PlayCard { card } => Ok(Self::PlayCard { card }),
            crate::api::Action::BeginNextHand => Ok(Self::BeginNextHand),
            // Hokm's trump call and Bidel's pass are not Shelem actions.
            crate::api::Action::CallTrump { .. } | crate::api::Action::PassCards { .. } => {
                Err(EngineError::WrongPhase)
            }
        }
    }
}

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
    /// The winning bid; 0 until the auction closes, and the floor the hand is scored against.
    pub(super) bid: u16,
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
    pub(super) last_hand: Option<HandSummary>,
    pub(super) winner: Option<Team>,
}

impl GameState {
    /// Starts a match at its first auction: the dealer is seeded, the deal is the same for the same
    /// seed, and the auction opens with the dealer's next seat (A2).
    pub fn new_match(seed: Option<u64>, difficulty: Difficulty) -> Self {
        Self::with_target(seed, difficulty, crate::shelem::MATCH_TARGET)
    }

    /// The same match at a different target. `new_match` is this with `shelem::MATCH_TARGET`
    /// (AC-27): one end condition, reachable in a test without playing to 1200.
    pub fn with_target(seed: Option<u64>, difficulty: Difficulty, target: u16) -> Self {
        let seed = seed.unwrap_or_else(seed_from_clock);
        let dealer = Seat::ALL[Rng::new(seed).below(Seat::ALL.len() as u64) as usize];
        Self::with_dealer(seed, difficulty, target, dealer, 1)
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
            bid: 0,
            trump: None,
            trick: Trick::new(),
            played: Vec::new(),
            last_trick: None,
            tricks_won: [0, 0],
            card_points: [0, 0],
            scores: [0, 0],
            last_hand: None,
            winner: None,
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
            Action::BeginNextHand => self.begin_next_hand()?,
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
        self.bid = best.amount;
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

        // The discard plus twelve played tricks: after the thirteenth the hand is over.
        if self.total_tricks() == TRICKS_IN_HAND {
            self.finish_hand();
        }
    }

    /// Scores the finished hand, fills its summary and ends the match if the points just reached
    /// the target (AC-22, AC-23, AC-25, AC-26).
    ///
    /// The dealer rotates one seat anticlockwise whatever the result (A2), so `last_hand` can name
    /// who deals next even when the match is over and no further hand starts.
    fn finish_hand(&mut self) {
        let declarer = self
            .declarer
            .expect("a hand that played thirteen tricks had a declarer");
        let hand = scoring::score_hand(self.card_points, self.tricks_won, declarer, self.bid);
        for (total, gained) in self.scores.iter_mut().zip(hand.points) {
            *total = total.saturating_add(gained);
        }
        self.last_hand = Some(HandSummary {
            hand_no: self.hand_no,
            tricks: self.tricks_won,
            points: hand.points,
            kot: None,
            next_hakem: None,
            next_dealer: self.dealer.next(),
            shelem: Some(ShelemHand {
                declarer,
                bid: self.bid,
                card_points: self.card_points,
                trick_points: self.tricks_won.map(|won| u16::from(won) * 5),
                made: hand.made,
                slam: hand.slam,
            }),
            bidel: None,
        });
        self.phase = match scoring::match_winner(self.scores, hand.points, self.target) {
            Some(winner) => {
                self.winner = Some(winner);
                Phase::MatchComplete
            }
            None => Phase::HandComplete,
        };
    }

    /// Deals the next hand from the same match seed, with the dealer one seat on (A2, AC-28). The
    /// fresh hand starts 0 tricks, 16 unseen cards in the deal, and no residual auction.
    fn begin_next_hand(&mut self) -> Result<(), EngineError> {
        self.expect_phase(Phase::HandComplete)?;
        self.dealer = self.dealer.next();
        self.hand_no = self.hand_no.saturating_add(1);
        let (hands, widow) = deal::deal(self.seed, self.hand_no, self.dealer);
        self.phase = Phase::Auction;
        self.current = self.dealer.next();
        self.hands = hands;
        self.widow = widow;
        self.bids = [None; SEATS];
        self.passed = [false; SEATS];
        self.best = None;
        self.declarer = None;
        self.bid = 0;
        self.trump = None;
        self.trick = Trick::new();
        self.played.clear();
        self.last_trick = None;
        self.tricks_won = [0, 0];
        self.card_points = [0, 0];
        Ok(())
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
    pub fn observe(&self, seat: Seat) -> Observation<'_> {
        Observation {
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

    /// One bot decision for the seat on turn: a bid, a discard or a card, through the same path the
    /// UI uses (AC-19, AC-29). The legal bid list and the pass ruling are the engine's own, so a
    /// level chooses among offered values and can never invent an illegal one.
    pub fn bot_turn(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        let view = self.view(seat);
        if view.current != seat {
            return None;
        }
        let observation = self.observe(seat);
        let policy = crate::shelem::bot::for_level(level);
        let mut rng = Rng::derive(self.seed, view.seq, seat);
        let action = match view.phase {
            Phase::Auction => {
                let legal = self.legal_bids();
                match policy.bid(&observation, &legal, self.may_pass(), &mut rng) {
                    Some(amount) => Action::Bid { amount },
                    None => Action::Pass,
                }
            }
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
            action: action.into(),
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

    /// AC-31: a decision sees its own seat's cards and public history only. The widow, another
    /// seat's hand and the discarded cards have no field in `Observation`, so this asserts the
    /// half that could regress: what an observation carries is exactly what everyone can see.
    #[test]
    fn ac31_the_observation_carries_only_public_information() {
        let mut state = GameState::new_match(Some(9), Difficulty::Normal);
        while state.phase == Phase::Auction {
            let seat = state.current;
            let turn = state.bot_turn(seat, Difficulty::Normal).expect("a bid");
            let action = Action::try_from(turn.action).expect("a Shelem bid");
            state.act(state.seq, action).expect("a legal bid");
        }

        let observation = state.observe(Seat::South);
        assert_eq!(
            observation.hand,
            state.hands[Seat::South as usize].as_slice(),
            "a policy sees exactly the cards its own seat holds"
        );
        assert!(
            observation.hand.len() <= 16,
            "no seat holds more than sixteen cards"
        );
        assert_eq!(
            state.observe(Seat::East).hand,
            state.hands[Seat::East as usize].as_slice(),
            "every seat's observation matches its own hand, and nobody else's"
        );

        // The auction is identical for every seat, because every bid and pass is public.
        let south = state
            .observe(Seat::South)
            .auction
            .expect("Shelem has an auction");
        let east = state
            .observe(Seat::East)
            .auction
            .expect("Shelem has an auction");
        assert_eq!(south.bids, east.bids);
        assert_eq!(south.passed, east.passed);
        assert_eq!(south.high, east.high);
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

#[cfg(test)]
mod match_tests {
    use super::*;

    /// One legal action from whichever seat is on turn, for the whole match: pass (or the minimum
    /// bid) in the auction, the first four cards on the discard, the first legal card in play.
    fn auto_act(state: &mut GameState) {
        let action = match state.phase {
            Phase::Auction => {
                if state.may_pass() {
                    Action::Pass
                } else {
                    Action::Bid {
                        amount: state.legal_bids()[0],
                    }
                }
            }
            Phase::Discard => Action::Discard {
                cards: state.hands[state.current as usize][..4]
                    .try_into()
                    .expect("the declarer holds sixteen"),
            },
            Phase::Playing => Action::PlayCard {
                card: state.legal_cards(state.current)[0],
            },
            Phase::HandComplete | Phase::MatchComplete => return,
            // Neither the trump call nor the pass-cards exchange is a Shelem phase.
            Phase::TrumpCall | Phase::Passing => {
                unreachable!("Shelem has no trump call and no Bidel pass")
            }
        };
        state.act(state.seq, action).expect("a legal action");
    }

    #[test]
    fn ac26_the_match_ends_on_the_hand_that_reaches_the_target_and_no_hand_starts_after() {
        let mut state = GameState::with_target(Some(7), Difficulty::Normal, 200);
        assert_eq!(state.target, 200);
        let mut hands = 0;
        while state.phase != Phase::MatchComplete {
            hands += 1;
            assert!(hands < 40, "the target is reached");
            while !matches!(state.phase, Phase::HandComplete | Phase::MatchComplete) {
                auto_act(&mut state);
            }
            if state.phase == Phase::HandComplete {
                state
                    .act(state.seq, Action::BeginNextHand)
                    .expect("the next hand starts");
            }
        }

        let winner = state.winner.expect("the winner is named");
        let loser = 1 - winner.index();
        assert!(state.scores[winner.index()] >= state.target);
        assert!(state.scores[winner.index()] >= state.scores[loser]);
        assert_eq!(
            state.last_hand.as_ref().map(|hand| hand.hand_no),
            Some(hands)
        );
        assert_eq!(
            state.act(state.seq, Action::BeginNextHand),
            Err(EngineError::WrongPhase),
            "no further hand starts"
        );
    }

    #[test]
    fn ac27_the_target_is_the_shelem_constant_and_hokms_is_untouched() {
        let state = GameState::new_match(Some(1), Difficulty::Normal);
        assert_eq!(state.target, 1200);
        assert_eq!(state.target, crate::shelem::MATCH_TARGET);
        assert_eq!(crate::hokm::MATCH_TARGET, 7, "Hokm's target is independent");
    }

    #[test]
    fn ac28_the_next_hand_rotates_the_dealer_and_deals_a_new_hand() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let first: Vec<Vec<Card>> = state.hands.to_vec();
        let dealer = state.dealer;
        while !matches!(state.phase, Phase::HandComplete | Phase::MatchComplete) {
            auto_act(&mut state);
        }
        let scores = state.scores;
        if state.phase == Phase::MatchComplete {
            // A 1200-point first hand is impossible; the guard keeps the test honest if it changes.
            return;
        }
        state
            .act(state.seq, Action::BeginNextHand)
            .expect("the next hand starts");

        assert_eq!(state.phase, Phase::Auction);
        assert_eq!(state.hand_no, 2);
        assert_eq!(state.dealer, dealer.next(), "the deal rotates one seat");
        assert_eq!(
            state.current,
            state.dealer.next(),
            "the new dealer's next bids"
        );
        assert_eq!(state.scores, scores, "the match score carries over");
        assert_eq!(state.tricks_won, [0, 0]);
        assert_eq!(state.auction_view().high, None);
        assert_eq!(state.widow.len(), 4);
        assert_eq!(
            state.hands.iter().map(Vec::len).collect::<Vec<_>>(),
            [12, 12, 12, 12]
        );
        assert_ne!(state.hands.to_vec(), first, "a new hand, not the same one");
        assert_eq!(state.last_hand.as_ref().map(|hand| hand.hand_no), Some(1));
    }

    #[test]
    fn ac23_a_slam_hand_pays_330_and_the_summary_names_it() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        // A hand in progress that the declarer's team swept: set the ledger the rule reads.
        state.declarer = Some(Seat::South);
        state.bid = 165;
        state.tricks_won = [13, 0];
        state.card_points = [100, 0];
        state.finish_hand();

        assert_eq!(state.scores, [330, 0]);
        let hand = state.last_hand.as_ref().expect("a summary");
        assert_eq!(hand.points, [330, 0]);
        assert_eq!(hand.tricks, [13, 0]);
        let shelem = hand.shelem.as_ref().expect("the Shelem row");
        assert!(shelem.slam && shelem.made);
        assert_eq!(shelem.bid, 165);
        assert_eq!(shelem.trick_points, [65, 0]);
        assert_eq!(shelem.card_points, [100, 0]);
    }
}
