//! Per-seat views and the bot observation (plan D2, D3; AC-31).
//!
//! A view is built for exactly one seat: `your_hand` is that seat's cards and `legal` is filled
//! only when that seat is on turn, so a screen or a policy can never reach another hand.

use serde::{Deserialize, Serialize};

use crate::api::{BotTurn, Difficulty, Turn};
use crate::core::card::{Card, Suit};
use crate::core::seat::{Seat, Team};
use crate::core::trick::{legal_cards, CompletedTrick, TrickView};
use crate::games::AnyAction;
use crate::hokm::bot::Observation;
use crate::hokm::scoring::Kot;
use crate::hokm::state::{Action, GameState, Phase};
use crate::rng::Rng;

/// One Hokm hand's public result (AC-19, AC-20): two team totals and the kot when one was scored.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct HandSummary {
    pub hand_no: u16,
    pub tricks: [u8; 2],
    pub points: [u16; 2],
    pub kot: Option<Kot>,
    pub next_hakem: Seat,
    pub next_dealer: Seat,
}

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
    pub fn view(&self, seat: Seat) -> View {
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
            Phase::HandComplete | Phase::MatchComplete => Turn::Idle,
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
    pub fn bot_turn(&self, level: Difficulty) -> Option<BotTurn> {
        let seat = self.current;
        let observation = self.observe(seat);
        let policy = crate::hokm::bot::for_level(level);
        let mut rng = Rng::derive(self.seed, self.seq, seat);
        let action = match self.phase {
            Phase::TrumpCall => Action::CallTrump {
                suit: policy.call_trump(&observation, &mut rng),
            },
            Phase::Playing => {
                let legal = legal_cards(self.hand(seat), self.trick.led_suit());
                Action::PlayCard {
                    card: policy.choose(&observation, &legal, &mut rng),
                }
            }
            _ => return None,
        };
        Some(BotTurn {
            action: AnyAction::Hokm(action),
            think_ms: crate::bot::think_ms(self.seed, self.seq, seat),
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
