//! The Bidel view (plan D2, D3): one function for one seat, and no field the seat may not see.

use crate::api::{Game, MatchView, PassDirection, Phase};
use crate::bidel::passing;
use crate::bidel::play;
use crate::bidel::state::GameState;
use crate::core::card::Card;
use crate::core::seat::Seat;

impl GameState {
    pub fn view(&self, seat: Seat) -> MatchView {
        MatchView {
            seq: self.seq,
            phase: self.phase,
            game: Game::Bidel,
            you: seat,
            difficulty: self.difficulty,
            target: crate::BIDEL_MATCH_TARGET,
            // Bidel scores four seats for themselves: `penalties` is the score, and the team pair
            // stays zero so the shared board never reads one game's score as another's.
            scores: [0, 0],
            hand_no: self.hand_no,
            // Four seats for themselves: no hâkem, no declarer and no trump (spec, Rules).
            hakem: None,
            dealer: self.dealer,
            trump: None,
            current: self.current,
            trick: self.trick_view(),
            last_trick: self.tricks.last().cloned(),
            your_hand: self.hands[seat as usize].clone(),
            legal: self.legal_cards(seat),
            hand_counts: std::array::from_fn(|index| self.hands[index].len() as u8),
            // No teams in Bidel: tricks are never a score here; the hand's row is `last_hand.bidel`.
            tricks_won: [0, 0],
            last_hand: self.last_hand.clone(),
            auction: None,
            // The team winner stays empty; Bidel's match end names a seat in `bidel_winner` (below).
            winner: None,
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
            pass_direction: passing::direction(self.hand_no).map(|direction| match direction {
                passing::Passing::Right => PassDirection::Right,
                passing::Passing::Left => PassDirection::Left,
                passing::Passing::Across => PassDirection::Across,
            }),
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
