//! The Bidel view (plan D2, D3): one function for one seat, and no field the seat may not see.

use serde::{Deserialize, Serialize};

use crate::api::Turn;
use crate::bidel::passing::{self, PassDirection};
use crate::bidel::play;
use crate::bidel::state::{GameState, Phase};
use crate::core::card::Card;
use crate::core::seat::Seat;
use crate::core::trick::{CompletedTrick, TrickView};

/// One Bidel hand's breakdown (plan D2, AC-10, AC-11): four seats and the moon, numbers only.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct BidelHand {
    /// Penalty points this hand, indexed by `Seat as usize`; the moon rule replaces them.
    pub penalty: [u16; 4],
    /// The seat that took all 26, if one did (AC-11).
    pub moon: Option<Seat>,
}

/// One Bidel hand's public result (AC-10…AC-13): the game's own row, no team totals.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct HandSummary {
    pub hand_no: u16,
    pub next_dealer: Seat,
    pub bidel: BidelHand,
}

/// Bidel's own board state (plan D1, T3): the envelope carries this as `state`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct View {
    pub phase: Phase,
    pub target: u16,
    pub hand_no: u16,
    pub dealer: Seat,
    pub current: Seat,
    pub trick: Option<TrickView>,
    pub last_trick: Option<CompletedTrick>,
    pub your_hand: Vec<Card>,
    pub legal: Vec<Card>,
    pub hand_counts: [u8; 4],
    pub last_hand: Option<HandSummary>,
    // The wire carries the player's score, which counts down from 0 to -100.
    pub penalties: [i16; 4],
    pub bidel_winner: Option<Seat>,
    pub hearts_broken: bool,
    pub first_trick: bool,
    pub pass_direction: Option<PassDirection>,
}

impl GameState {
    /// The game's own fields for one seat, with the envelope's `seq`/`difficulty`/`turn` left out.
    pub fn view(&self, seat: Seat) -> View {
        View {
            phase: self.phase,
            target: crate::bidel::MATCH_TARGET,
            hand_no: self.hand_no,
            dealer: self.dealer,
            current: self.current,
            trick: self.trick_view(),
            last_trick: self.tricks.last().cloned(),
            your_hand: self.hands[seat as usize].clone(),
            legal: self.legal_cards(seat),
            hand_counts: std::array::from_fn(|index| self.hands[index].len() as u8),
            last_hand: self.last_hand.clone(),
            // The one place the sign flips: the engine counts a positive cost up to the target, the
            // wire carries the player's score, which counts down from 0 to -100.
            penalties: self.penalties.map(|cost| -(cost as i16)),
            // The fewest penalties once the match is over, or `None` while it runs or when the
            // final-hand tie-break cannot separate two seats — a drawn match (AC-13).
            bidel_winner: self.winner,
            // Both flags let the board say the rules in words instead of dimming a card and hoping
            // the player guesses why (AC-7, AC-8, AC-16).
            hearts_broken: self.hearts_broken,
            first_trick: self.first_trick(),
            // The engine's cycle names where this hand's three cards go; the board renders the word
            // and the glyph from this field instead of re-deriving the table (AC-3).
            pass_direction: passing::direction(self.hand_no),
        }
    }

    /// Who owes the next decision (plan D1): the game derives it from its own phase and seat.
    pub fn turn(&self) -> Turn {
        match self.phase {
            Phase::Passing | Phase::Playing => {
                if self.current == crate::bidel::LOCAL {
                    Turn::Human
                } else {
                    Turn::Bot
                }
            }
            Phase::HandComplete | Phase::MatchComplete => Turn::Idle,
        }
    }

    /// The cards this seat may act with: its whole hand while it owes its pass (AC-4) and, on its
    /// turn in play, whatever `play::legal` offers — the one place that knows the card rules
    /// (plan D4, AC-6).
    pub(super) fn legal_cards(&self, seat: Seat) -> Vec<Card> {
        match self.phase {
            Phase::Passing if seat == self.current => self.hands[seat as usize].clone(),
            Phase::Playing => play::legal(self, seat),
            _ => Vec::new(),
        }
    }
}
