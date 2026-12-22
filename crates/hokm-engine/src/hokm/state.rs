//! Hokm state machine: deal, trump call, play, hand end, hâkem rotation
//! (research lines 30-37, plan D2).

use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::api::{CompletedTrick, Difficulty, EngineError, HandSummary, Phase};
use crate::core::card::{Card, Suit};
use crate::core::seat::{Seat, Team};
use crate::core::trick::{is_legal, PlayedCard, Trick};
use crate::hokm::deal::{self, Hands, BATCHES};
use crate::hokm::scoring;
use crate::rng::Rng;

/// Tricks that end a hand: the first team to seven (research line 35).
pub const TRICKS_TO_WIN_HAND: u8 = 7;

/// One Hokm move, tagged by its type (plan D1, T6a): the seat on turn is derived from state.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    CallTrump { suit: Suit },
    PlayCard { card: Card },
    BeginNextHand,
}

impl From<Action> for crate::api::Action {
    fn from(action: Action) -> Self {
        match action {
            Action::CallTrump { suit } => Self::CallTrump { suit },
            Action::PlayCard { card } => Self::PlayCard { card },
            Action::BeginNextHand => Self::BeginNextHand,
        }
    }
}

impl TryFrom<crate::api::Action> for Action {
    type Error = EngineError;

    fn try_from(action: crate::api::Action) -> Result<Self, Self::Error> {
        match action {
            crate::api::Action::CallTrump { suit } => Ok(Self::CallTrump { suit }),
            crate::api::Action::PlayCard { card } => Ok(Self::PlayCard { card }),
            crate::api::Action::BeginNextHand => Ok(Self::BeginNextHand),
            // Shelem's auction and Bidel's exchange are not Hokm actions.
            crate::api::Action::Bid { .. }
            | crate::api::Action::Pass
            | crate::api::Action::Discard { .. }
            | crate::api::Action::PassCards { .. } => Err(EngineError::WrongPhase),
        }
    }
}

/// One Hokm match: the per-hand rules state plus the protocol counter (plan D2).
#[derive(Debug)]
pub struct GameState {
    pub(super) seed: u64,
    pub(super) difficulty: Difficulty,
    pub(super) target: u8,
    pub(super) seq: u32,
    pub(super) phase: Phase,
    pub(super) hand_no: u16,
    pub(super) hakem: Seat,
    pub(super) dealer: Seat,
    pub(super) trump: Option<Suit>,
    pub(super) current: Seat,
    pub(super) hands: Hands,
    /// Shuffled cards not yet dealt; empty once the trump call has dealt the last batch.
    pub(super) deck: Vec<Card>,
    pub(super) trick: Trick,
    pub(super) played: Vec<PlayedCard>,
    pub(super) last_trick: Option<CompletedTrick>,
    pub(super) tricks_won: [u8; 2],
    pub(super) scores: [u8; 2],
    pub(super) winner: Option<Team>,
    pub(super) last_hand: Option<HandSummary>,
}

impl GameState {
    /// Starts a match and deals its first hand. The hâkem is random but seeded, so a seed replays
    /// the same match (AC-28); `None` takes the clock once and stores it for the decision log.
    pub fn new_match(seed: Option<u64>, difficulty: Difficulty) -> Self {
        Self::with_target(seed, difficulty, crate::hokm::MATCH_TARGET)
    }

    /// The same match at a different target. `new_match` is this with `MATCH_TARGET` (AC-24):
    /// one end condition, reachable in a test without playing seven points.
    pub fn with_target(seed: Option<u64>, difficulty: Difficulty, target: u8) -> Self {
        let seed = seed.unwrap_or_else(seed_from_clock);
        let mut rng = Rng::new(seed);
        let hakem = Seat::ALL[rng.below(Seat::ALL.len() as u64) as usize];
        let mut state = Self {
            seed,
            difficulty,
            target,
            seq: 0,
            phase: Phase::TrumpCall,
            hand_no: 1,
            hakem,
            // The hâkem deals the first hand; both later rules ("the same dealer", "the previous
            // hâkem deals") are then expressed from this starting point.
            dealer: hakem,
            trump: None,
            current: hakem,
            hands: Hands::default(),
            deck: Vec::new(),
            trick: Trick::new(),
            played: Vec::new(),
            last_trick: None,
            tricks_won: [0, 0],
            scores: [0, 0],
            winner: None,
            last_hand: None,
        };
        state.start_hand();
        state
    }

    /// Applies one action. Every check runs before any mutation, so `Err` changes nothing; `seq`
    /// advances only on success (plan D2).
    pub fn act(&mut self, seq: u32, action: Action) -> Result<(), EngineError> {
        if seq != self.seq {
            return Err(EngineError::StaleSeq);
        }
        match action {
            Action::CallTrump { suit } => self.call_trump(suit)?,
            Action::PlayCard { card } => self.play_card(card)?,
            Action::BeginNextHand => self.begin_next_hand()?,
        }
        self.seq = self.seq.wrapping_add(1);
        Ok(())
    }

    /// The public play history of this hand, in play order (public: bots count voids from it).
    pub fn played(&self) -> &[PlayedCard] {
        &self.played
    }

    /// The match seed: bot decisions derive their stream from it, so a match replays exactly.
    pub fn seed(&self) -> u64 {
        self.seed
    }

    fn start_hand(&mut self) {
        self.phase = Phase::TrumpCall;
        self.trump = None;
        self.current = self.hakem;
        self.hands = Hands::default();
        self.deck = deal::deck_for(self.seed, self.hand_no);
        self.trick = Trick::new();
        self.played.clear();
        self.last_trick = None;
        self.tricks_won = [0, 0];
        deal::deal_batch(&mut self.hands, &mut self.deck, self.hakem, BATCHES[0]);
    }

    fn call_trump(&mut self, suit: Suit) -> Result<(), EngineError> {
        if self.phase != Phase::TrumpCall {
            return Err(EngineError::WrongPhase);
        }
        self.trump = Some(suit);
        deal::deal_batch(&mut self.hands, &mut self.deck, self.hakem, BATCHES[1]);
        deal::deal_batch(&mut self.hands, &mut self.deck, self.hakem, BATCHES[2]);
        self.phase = Phase::Playing;
        self.current = self.hakem;
        Ok(())
    }

    fn play_card(&mut self, card: Card) -> Result<(), EngineError> {
        if self.phase != Phase::Playing {
            return Err(EngineError::WrongPhase);
        }
        let seat = self.current;
        let hand = &self.hands[seat as usize];
        if !hand.contains(&card) || !is_legal(hand, self.trick.led_suit(), card) {
            return Err(EngineError::IllegalCard);
        }

        let hand = &mut self.hands[seat as usize];
        if let Some(index) = hand.iter().position(|held| *held == card) {
            hand.remove(index);
        }
        // `Playing` always holds a trick under four cards: a full trick is closed in this call.
        self.trick.play(seat, card);
        self.played.push(PlayedCard { seat, card });

        if self.trick.plays().len() == Seat::ALL.len() {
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
        let plays = self
            .trick
            .plays()
            .iter()
            .map(|played| (played.seat, played.card))
            .collect();
        self.last_trick = Some(CompletedTrick { plays, winner });
        self.trick = Trick::new();
        self.current = winner;

        let team = winner.team().index();
        self.tricks_won[team] = self.tricks_won[team].saturating_add(1);
        if self.tricks_won[team] >= TRICKS_TO_WIN_HAND {
            self.finish_hand();
        }
    }

    /// Scores the finished hand and ends the match if the points just reached the target
    /// (AC-20, AC-22). `last_hand` is filled even when the match ends on this trick, so the end
    /// screen can show the hand it was won on.
    fn finish_hand(&mut self) {
        let score = scoring::score_hand(self.tricks_won, self.hakem.team());
        for (total, gained) in self.scores.iter_mut().zip(score.points) {
            *total = total.saturating_add(gained);
        }
        let (next_hakem, next_dealer) = self.next_roles();
        self.last_hand = Some(HandSummary {
            hand_no: self.hand_no,
            tricks: self.tricks_won,
            points: score.points.map(u16::from),
            kot: score.kot,
            next_hakem: Some(next_hakem),
            next_dealer,
            shelem: None,
            bidel: None,
        });

        self.phase = match self.scores.iter().position(|points| *points >= self.target) {
            Some(team) => {
                self.winner = Some(if team == 0 { Team::A } else { Team::B });
                Phase::MatchComplete
            }
            None => Phase::HandComplete,
        };
    }

    /// AC-21 / research line 37: the hâkem's team keeps the role and the dealer; otherwise the
    /// role passes one seat anticlockwise and the previous hâkem deals. One function, so the
    /// summary's `next_hakem` can never disagree with the seat that actually calls trump.
    fn next_roles(&self) -> (Seat, Seat) {
        let hakem_team = self.hakem.team().index();
        if self.tricks_won[hakem_team] >= TRICKS_TO_WIN_HAND {
            (self.hakem, self.dealer)
        } else {
            (self.hakem.next(), self.hakem)
        }
    }

    fn begin_next_hand(&mut self) -> Result<(), EngineError> {
        if self.phase != Phase::HandComplete {
            return Err(EngineError::WrongPhase);
        }
        let (hakem, dealer) = self.next_roles();
        self.hakem = hakem;
        self.dealer = dealer;
        self.hand_no = self.hand_no.saturating_add(1);
        self.start_hand();
        Ok(())
    }
}

/// Seed when the client passes `None` (plan D4): the clock once, then stored and replayed.
fn seed_from_clock() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_nanos() as u64)
}
