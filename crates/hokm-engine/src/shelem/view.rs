//! The Shelem view (plan D2, D3): one function for one seat, and no field the seat may not see.

use crate::api::{Game, MatchView};
use crate::core::seat::Seat;
use crate::shelem::state::{opening_auction, GameState};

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
            // Shelem has a declarer, not a hâkem; the declarer arrives with the auction close (T2).
            hakem: None,
            dealer: self.dealer,
            // Set by the first card led (T3), never by the deal.
            trump: None,
            current: self.current,
            trick: None,
            last_trick: None,
            your_hand: self.hands[seat as usize].clone(),
            // The 16 selectable cards belong to `discard` (T3); nothing is legal in the auction.
            legal: Vec::new(),
            hand_counts: std::array::from_fn(|index| self.hands[index].len() as u8),
            tricks_won: self.tricks_won,
            last_hand: None,
            auction: Some(opening_auction()),
            winner: None,
        }
    }
}
