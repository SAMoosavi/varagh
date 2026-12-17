//! The Shelem view (plan D2, D3): one function for one seat, and no field the seat may not see.

use serde::{Deserialize, Serialize};

use crate::api::{
    AuctionView, CompletedTrick, Game, HandSummary, MatchView, Phase, TrickView, Turn,
};
use crate::core::card::{Card, Suit};
use crate::core::seat::{Seat, Team};
use crate::shelem::state::GameState;

/// Shelem's own board state (plan D1, T3): the envelope carries this as `state`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct View {
    pub phase: Phase,
    pub target: u16,
    pub scores: [u16; 2],
    pub hand_no: u16,
    pub dealer: Seat,
    // Set by the first card led, never by the deal (A8).
    pub trump: Option<Suit>,
    pub current: Seat,
    pub trick: Option<TrickView>,
    pub last_trick: Option<CompletedTrick>,
    pub your_hand: Vec<Card>,
    pub legal: Vec<Card>,
    pub hand_counts: [u8; 4],
    pub tricks_won: [u8; 2],
    pub last_hand: Option<HandSummary>,
    // Present from the deal until the hand ends; the widow has no field anywhere (AC-6).
    pub auction: AuctionView,
    pub winner: Option<Team>,
}

impl GameState {
    /// The game's own fields for one seat, with the envelope's `seq`/`difficulty`/`turn` left out.
    pub fn payload(&self, seat: Seat) -> View {
        View {
            phase: self.phase,
            target: self.target,
            scores: self.scores,
            hand_no: self.hand_no,
            dealer: self.dealer,
            trump: self.trump,
            current: self.current,
            trick: self.trick_view(),
            last_trick: self.last_trick.clone(),
            your_hand: self.hands[seat as usize].clone(),
            legal: self.legal_cards(seat),
            hand_counts: std::array::from_fn(|index| self.hands[index].len() as u8),
            tricks_won: self.tricks_won,
            last_hand: self.last_hand.clone(),
            auction: self.auction_view(),
            winner: self.winner,
        }
    }

    /// The flat wire view, derived from the payload so the shipped fixture stays byte-identical.
    pub fn legacy_view(&self, seat: Seat) -> MatchView {
        let state = self.payload(seat);
        MatchView {
            seq: self.seq,
            phase: state.phase,
            game: Game::Shelem,
            you: seat,
            difficulty: self.difficulty,
            target: state.target,
            scores: state.scores,
            hand_no: state.hand_no,
            // Shelem has a declarer, not a hâkem; it is read from `auction` (AC-24).
            hakem: None,
            dealer: state.dealer,
            trump: state.trump,
            current: state.current,
            trick: state.trick,
            last_trick: state.last_trick,
            your_hand: state.your_hand,
            legal: state.legal,
            hand_counts: state.hand_counts,
            tricks_won: state.tricks_won,
            last_hand: state.last_hand,
            auction: Some(state.auction),
            winner: state.winner,
            bidel_winner: None,
            // Shelem keeps two team scores; `penalties` is Bidel's four-seat column (plan D2).
            penalties: [0; 4],
            // Shelem has no heart-breaking and no first-trick ban; both are Bidel's (AC-7, AC-8).
            hearts_broken: false,
            first_trick: false,
            // Shelem has no exchange, so there is no pass direction (plan D2).
            pass_direction: None,
        }
    }

    pub fn view(&self, seat: Seat) -> MatchView {
        self.legacy_view(seat)
    }

    /// Who owes the next decision (plan D1): the game derives it from its own phase and seat.
    pub fn turn(&self) -> Turn {
        match self.phase {
            Phase::Auction | Phase::Discard | Phase::Playing => {
                if self.current == crate::shelem::LOCAL {
                    Turn::Human
                } else {
                    Turn::Bot
                }
            }
            Phase::TrumpCall | Phase::Passing | Phase::HandComplete | Phase::MatchComplete => {
                Turn::Idle
            }
        }
    }
}
