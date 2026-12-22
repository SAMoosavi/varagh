//! The Shelem view (plan D2, D3): one function for one seat, and no field the seat may not see.

use serde::{Deserialize, Serialize};

use crate::api::Turn;
use crate::core::card::{Card, Suit};
use crate::core::seat::{Seat, Team};
use crate::core::trick::{CompletedTrick, TrickView};
use crate::shelem::state::{GameState, Phase};

/// A seat and the value it offered (AC-10): the best bid and its holder in one typed pair.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Bid {
    pub seat: Seat,
    pub amount: u16,
}

/// The public auction, present from the first deal until the hand ends (plan D2): Shelem's own
/// payload type, not a field the shared envelope knows.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuctionView {
    /// The best bid so far, `None` until the first bid: the UI never derives the auction state.
    pub high: Option<Bid>,
    /// Each seat's last value offered, indexed by `Seat as usize`.
    pub bids: [Option<u16>; 4],
    /// Seats that passed, which is final (AC-10).
    pub passed: [bool; 4],
    /// The complete legal set for the seat on turn, exactly (AC-9).
    pub legal_bids: Vec<u16>,
    /// False only for the fourth seat when the three before it passed with no bid (AC-12).
    pub may_pass: bool,
    /// `None` until the auction closes (AC-13).
    pub declarer: Option<Seat>,
}

/// One Shelem hand's breakdown (AC-25), numbers only (plan D3): no field can hold a card, so the
/// widow and the discard have nowhere to leak into.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ShelemHand {
    pub declarer: Seat,
    pub bid: u16,
    pub card_points: [u16; 2],
    pub trick_points: [u16; 2],
    pub made: bool,
    pub slam: bool,
}

/// One Shelem hand's public result (AC-25): two team totals and the game's own row.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct HandSummary {
    pub hand_no: u16,
    pub tricks: [u8; 2],
    pub points: [u16; 2],
    pub next_dealer: Seat,
    pub shelem: ShelemHand,
}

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
    pub fn view(&self, seat: Seat) -> View {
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
            Phase::HandComplete | Phase::MatchComplete => Turn::Idle,
        }
    }
}
