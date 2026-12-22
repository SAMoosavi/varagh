//! The Bidel view (plan D2, D3): one function for one seat, and no field the seat may not see.

use serde::{Deserialize, Serialize};

use crate::api::{CompletedTrick, Game, HandSummary, MatchView, Phase, TrickView, Turn};
use crate::bidel::passing::{self, PassDirection};
use crate::bidel::play;
use crate::bidel::state::GameState;
use crate::core::card::Card;
use crate::core::seat::Seat;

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
    pub fn payload(&self, seat: Seat) -> View {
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

    /// The flat wire view, derived from the payload so the shipped fixture stays byte-identical.
    pub fn legacy_view(&self, seat: Seat) -> MatchView {
        let state = self.payload(seat);
        MatchView {
            seq: self.seq,
            phase: state.phase,
            game: Game::Bidel,
            you: seat,
            difficulty: self.difficulty,
            target: state.target,
            // Bidel scores four seats for themselves: `penalties` is the score, and the team pair
            // stays zero so the shared board never reads one game's score as another's.
            scores: [0, 0],
            hand_no: state.hand_no,
            // Four seats for themselves: no hâkem, no declarer and no trump (spec, Rules).
            hakem: None,
            dealer: state.dealer,
            trump: None,
            current: state.current,
            trick: state.trick,
            last_trick: state.last_trick,
            your_hand: state.your_hand,
            legal: state.legal,
            hand_counts: state.hand_counts,
            // No teams in Bidel: tricks are never a score here; the hand's row is `last_hand.bidel`.
            tricks_won: [0, 0],
            last_hand: state.last_hand,
            auction: None,
            // The team winner stays empty; Bidel's match end names a seat in `bidel_winner` (below).
            winner: None,
            bidel_winner: state.bidel_winner,
            penalties: state.penalties,
            hearts_broken: state.hearts_broken,
            first_trick: state.first_trick,
            pass_direction: state.pass_direction.map(crate::api::PassDirection::from),
        }
    }

    pub fn view(&self, seat: Seat) -> MatchView {
        self.legacy_view(seat)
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
            Phase::TrumpCall
            | Phase::Auction
            | Phase::Discard
            | Phase::HandComplete
            | Phase::MatchComplete => Turn::Idle,
        }
    }

    /// The cards this seat may act with: its whole hand while it owes its pass (AC-4) and, on its
    /// turn in play, whatever `play::legal` offers — the one place that knows the card rules
    /// (plan D4, AC-6).
    fn legal_cards(&self, seat: Seat) -> Vec<Card> {
        match self.phase {
            Phase::Passing if seat == self.current => self.hands[seat as usize].clone(),
            Phase::Playing => play::legal(self, seat),
            _ => Vec::new(),
        }
    }
}

/// The flat wire's pass direction until T7 deletes it: Bidel's own enum projects into it here.
impl From<PassDirection> for crate::api::PassDirection {
    fn from(direction: PassDirection) -> Self {
        match direction {
            PassDirection::Right => Self::Right,
            PassDirection::Left => Self::Left,
            PassDirection::Across => Self::Across,
        }
    }
}
