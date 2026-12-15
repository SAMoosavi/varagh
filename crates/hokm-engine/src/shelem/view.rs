//! The Shelem view (plan D2, D3): one function for one seat, and no field the seat may not see.

use crate::api::{Game, MatchView};
use crate::core::seat::Seat;
use crate::shelem::state::GameState;

impl GameState {
    pub fn view(&self, seat: Seat) -> MatchView {
        MatchView {
            seq: self.seq,
            phase: self.phase,
            game: Game::Shelem,
            you: seat,
            difficulty: self.difficulty,
            target: self.target,
            scores: self.scores,
            hand_no: self.hand_no,
            // Shelem has a declarer, not a hâkem; it is read from `auction` (AC-24).
            hakem: None,
            dealer: self.dealer,
            // Set by the first card led, never by the deal (A8).
            trump: self.trump,
            current: self.current,
            trick: self.trick_view(),
            last_trick: self.last_trick.clone(),
            your_hand: self.hands[seat as usize].clone(),
            legal: self.legal_cards(seat),
            hand_counts: std::array::from_fn(|index| self.hands[index].len() as u8),
            tricks_won: self.tricks_won,
            last_hand: self.last_hand.clone(),
            // Present from the deal until the hand ends; the widow has no field anywhere (AC-6).
            auction: Some(self.auction_view()),
            winner: self.winner,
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
}
