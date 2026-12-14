//! The Shelem view (plan D2, D3): one function for one seat, and no field the seat may not see.

use crate::api::{Game, MatchView, Phase};
use crate::core::card::Card;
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
            // Set by the first card led (T3), never by the deal (A8).
            trump: None,
            current: self.current,
            trick: None,
            last_trick: None,
            your_hand: self.hands[seat as usize].clone(),
            legal: self.legal_cards(seat),
            hand_counts: std::array::from_fn(|index| self.hands[index].len() as u8),
            tricks_won: self.tricks_won,
            last_hand: None,
            // Present from the deal until the hand ends; the widow has no field anywhere (AC-6).
            auction: Some(self.auction_view()),
            winner: None,
        }
    }

    /// The cards this seat may act with: the declarer's 16 while it must discard (AC-7, AC-16).
    /// Bidding is not card play, and T3 adds the play phase, so nothing else is legal yet.
    fn legal_cards(&self, seat: Seat) -> Vec<Card> {
        if self.phase == Phase::Discard && seat == self.current {
            self.hands[seat as usize].clone()
        } else {
            Vec::new()
        }
    }
}
