//! Per-seat views and the bot observation (plan D2, D3; AC-31).
//!
//! A view is built for exactly one seat: `your_hand` is that seat's cards and `legal` is filled
//! only when that seat is on turn, so a screen or a policy can never reach another hand.

use serde::{Deserialize, Serialize};

use crate::api::{
    BotTurn, CompletedTrick, Difficulty, Game, HandSummary, MatchView, Phase, TrickView, Turn,
};
use crate::core::card::{Card, Suit};
use crate::core::seat::{Seat, Team};
use crate::core::trick::legal_cards;
use crate::hokm::bot::Observation;
use crate::hokm::state::{Action, GameState};
use crate::rng::Rng;

/// Hokm's own board state (plan D1, T3): the envelope carries this as `state`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct View {
    pub phase: Phase,
    pub target: u16,
    pub scores: [u16; 2],
    pub hand_no: u16,
    pub hakem: Seat,
    pub dealer: Seat,
    pub trump: Option<Suit>,
    pub current: Seat,
    pub trick: Option<TrickView>,
    pub last_trick: Option<CompletedTrick>,
    pub your_hand: Vec<Card>,
    pub legal: Vec<Card>,
    pub hand_counts: [u8; 4],
    pub tricks_won: [u8; 2],
    pub last_hand: Option<HandSummary>,
    pub winner: Option<Team>,
}

impl GameState {
    /// The game's own fields for one seat, with the envelope's `seq`/`difficulty`/`turn` left out.
    pub fn payload(&self, seat: Seat) -> View {
        View {
            phase: self.phase,
            target: u16::from(self.target),
            scores: [u16::from(self.scores[0]), u16::from(self.scores[1])],
            hand_no: self.hand_no,
            hakem: self.hakem,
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
            winner: self.winner,
        }
    }

    /// The flat wire view, derived from the payload so the shipped fixture stays byte-identical.
    pub fn legacy_view(&self, seat: Seat) -> MatchView {
        let state = self.payload(seat);
        MatchView {
            seq: self.seq,
            phase: state.phase,
            game: Game::Hokm,
            you: seat,
            difficulty: self.difficulty,
            target: state.target,
            scores: state.scores,
            hand_no: state.hand_no,
            hakem: Some(state.hakem),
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
            auction: None,
            winner: state.winner,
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

    pub fn view(&self, seat: Seat) -> MatchView {
        self.legacy_view(seat)
    }

    /// Who owes the next decision (plan D1): the game derives it from its own phase and seat.
    pub fn turn(&self) -> Turn {
        match self.phase {
            Phase::TrumpCall | Phase::Playing => {
                if self.current == crate::hokm::LOCAL {
                    Turn::Human
                } else {
                    Turn::Bot
                }
            }
            Phase::Auction
            | Phase::Passing
            | Phase::Discard
            | Phase::HandComplete
            | Phase::MatchComplete => Turn::Idle,
        }
    }

    pub fn observe(&self, seat: Seat) -> Observation<'_> {
        Observation {
            seat,
            hand: self.hand(seat),
            trick: self.trick_view(),
            played: &self.played,
            trump: self.trump,
            hand_counts: self.hand_counts(),
            tricks_won: &self.tricks_won,
            scores: [u16::from(self.scores[0]), u16::from(self.scores[1])],
        }
    }

    /// One bot decision for the seat on turn (plan D5, AC-25): the derived RNG and the policy map
    /// make polling pure and repeatable.
    pub fn bot_turn(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        let view = self.view(seat);
        if view.current != seat {
            return None;
        }
        let observation = self.observe(seat);
        let policy = crate::hokm::bot::for_level(level);
        let mut rng = Rng::derive(self.seed, view.seq, seat);
        let action = match view.phase {
            Phase::TrumpCall => Action::CallTrump {
                suit: policy.call_trump(&observation, &mut rng),
            },
            Phase::Playing => Action::PlayCard {
                card: policy.choose(&observation, &view.legal, &mut rng),
            },
            _ => return None,
        };
        Some(BotTurn {
            seat,
            action: action.into(),
            think_ms: crate::api::think_ms(self.seed, view.seq, seat),
            level,
        })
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
