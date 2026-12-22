//! The Pasur view: one seat's payload and the public table — never the opponent's hand.
//!
//! Seats are game-local `u8` indices (0 and 1), not the four-seat trick ring (plan D4).

use serde::{Deserialize, Serialize};

use crate::api::Turn;
use crate::core::card::Card;
use crate::pasur::rules::{self, LegalMove, NoSur};
use crate::pasur::scoring::DealScore;
use crate::pasur::state::{GameState, Phase};
use crate::pasur::LOCAL;

/// One seat's result for the deal just finished.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct DealSummary {
    pub hand_no: u16,
    pub scores: [DealScore; 2],
    pub totals: [u16; 2],
    pub next_first: u8,
}

/// The last card played and every public consequence of it, including a sweep or a clear that
/// did not score a sur.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LastAction {
    pub seat: u8,
    pub card: Card,
    pub take: Vec<Card>,
    pub sur: bool,
    pub no_sur: Option<NoSur>,
    pub sweep: Vec<Card>,
    /// Who received the sweep; `Some` exactly when `sweep` is non-empty.
    pub sweeper: Option<u8>,
    pub dealt: bool,
}

/// Pasur's board state for one seat (plan D1, D3, D4).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct View {
    pub phase: Phase,
    pub target: u16,
    pub hand_no: u16,
    pub current: u8,
    pub table: Vec<Card>,
    pub deck_count: u8,
    pub hand_counts: [u8; 2],
    pub pile_counts: [u8; 2],
    pub surs: [u8; 2],
    pub scores: [u16; 2],
    pub your_hand: Vec<Card>,
    pub legal: Vec<LegalMove>,
    pub last_action: Option<LastAction>,
    pub last_deal: Option<DealSummary>,
    pub winner: Option<u8>,
}

impl GameState {
    /// The game's own fields for one seat; the envelope supplies `seq`/`difficulty`/`turn`.
    pub fn view(&self, seat: u8) -> View {
        let seat_index = usize::from(seat) % 2;
        View {
            phase: self.phase,
            target: self.target,
            hand_no: self.hand_no,
            current: self.current,
            table: self.table.clone(),
            deck_count: self.deck.len() as u8,
            hand_counts: std::array::from_fn(|index| self.hands[index].len() as u8),
            pile_counts: std::array::from_fn(|index| self.caps[index].len() as u8),
            surs: self.surs,
            scores: self.scores,
            your_hand: self.hands[seat_index].clone(),
            legal: if self.phase == Phase::Playing && seat == self.current {
                rules::moves(&self.table, &self.hands[seat_index])
            } else {
                Vec::new()
            },
            last_action: self.last_action.clone(),
            last_deal: self.last_deal.clone(),
            winner: self.winner,
        }
    }

    /// Who owes the next decision: the seat on turn in play, nobody at a deal or match end.
    pub fn turn(&self) -> Turn {
        match self.phase {
            Phase::Playing => {
                if self.current == LOCAL {
                    Turn::Human
                } else {
                    Turn::Bot
                }
            }
            Phase::DealComplete | Phase::MatchComplete => Turn::Idle,
        }
    }
}
