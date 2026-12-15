//! Per-seat views and the bot observation (plan D2, D3; AC-31).
//!
//! A view is built for exactly one seat: `your_hand` is that seat's cards and `legal` is filled
//! only when that seat is on turn, so a screen or a policy can never reach another hand.

use crate::api::{BotObservation, Game, MatchView, Phase, TrickView};
use crate::core::card::Card;
use crate::core::seat::Seat;
use crate::core::trick::legal_cards;
use crate::hokm::state::GameState;

impl GameState {
    pub fn view(&self, seat: Seat) -> MatchView {
        MatchView {
            seq: self.seq,
            phase: self.phase,
            game: Game::Hokm,
            you: seat,
            difficulty: self.difficulty,
            target: u16::from(self.target),
            scores: [u16::from(self.scores[0]), u16::from(self.scores[1])],
            hand_no: self.hand_no,
            hakem: Some(self.hakem),
            dealer: self.dealer,
            trump: self.trump,
            current: self.current,
            trick: self.trick_view(),
            last_trick: self.last_trick.clone(),
            your_hand: self.hand(seat).to_vec(),
            legal: if self.phase == Phase::Playing && seat == self.current {
                legal_cards(self.hand(seat), self.trick.led_suit())
            } else {
                Vec::new()
            },
            hand_counts: self.hand_counts(),
            tricks_won: self.tricks_won,
            last_hand: self.last_hand.clone(),
            auction: None,
            winner: self.winner,
            bidel_winner: None,
            // Hokm keeps two team scores; `penalties` is Bidel's four-seat column (plan D2).
            penalties: [0; 4],
            // Hokm has no heart-breaking and no first-trick ban; both are Bidel's (AC-7, AC-8).
            hearts_broken: false,
            first_trick: false,
            // Hokm has no exchange, so there is no pass direction (plan D2).
            pass_direction: None,
        }
    }

    pub fn observe(&self, seat: Seat) -> BotObservation<'_> {
        BotObservation {
            seat,
            hand: self.hand(seat),
            trick: self.trick_view(),
            played: &self.played,
            trump: self.trump,
            hand_counts: self.hand_counts(),
            tricks_won: &self.tricks_won,
            scores: [u16::from(self.scores[0]), u16::from(self.scores[1])],
            auction: None,
        }
    }

    fn hand(&self, seat: Seat) -> &[Card] {
        &self.hands[seat as usize]
    }

    /// `None` for an empty trick: there is no leader and no led suit to report.
    fn trick_view(&self) -> Option<TrickView> {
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

    fn hand_counts(&self) -> [u8; 4] {
        std::array::from_fn(|index| self.hands[index].len() as u8)
    }
}
