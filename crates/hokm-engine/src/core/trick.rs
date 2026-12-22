//! Follow-suit legality (AC-15) and trick resolution (AC-16).
//!
//! Trump is `Option<Suit>`: `Some(suit)` when the game has a trump suit, `None` when it does not
//! (a plain whist round, or before the first lead decides) — the same cells serve both. Legality
//! itself never depends on trump: you must follow the suit that was led.
//!
//! "Called suit" in the rule text means the **led** suit: the suit of the first card played to the
//! trick. There is no separate call.

use serde::{Deserialize, Serialize};

use crate::core::card::{Card, Suit};
use crate::core::seat::{Seat, SEATS};

/// One seat's card inside a trick, in play order.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayedCard {
    pub seat: Seat,
    pub card: Card,
}

/// The trick in progress on the wire: the leader and led suit of the first card, and the plays so
/// far. `core` owns the geometry, so each trick game's payload shares one wire mirror.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrickView {
    pub led_by: Seat,
    pub led_suit: Suit,
    pub plays: Vec<(Seat, Card)>,
}

/// The cards played to one completed trick, in play order, and who took it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CompletedTrick {
    pub plays: Vec<(Seat, Card)>,
    pub winner: Seat,
}

/// The cards played to the current trick, in play order.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Trick {
    plays: Vec<PlayedCard>,
}

impl Trick {
    pub fn new() -> Self {
        Self::default()
    }

    /// Records a play. Returns `false` (and changes nothing) when the trick already holds all
    /// `SEATS` cards, so an over-full trick is impossible rather than a panic.
    pub fn play(&mut self, seat: Seat, card: Card) -> bool {
        if self.plays.len() >= SEATS {
            return false;
        }
        self.plays.push(PlayedCard { seat, card });
        true
    }

    pub fn plays(&self) -> &[PlayedCard] {
        &self.plays
    }

    /// Seat that played first; `None` before the trick is opened.
    pub fn led_by(&self) -> Option<Seat> {
        self.plays.first().map(|played| played.seat)
    }

    /// Suit that must be followed; `None` before the trick is opened.
    pub fn led_suit(&self) -> Option<Suit> {
        self.plays.first().map(|played| played.card.suit)
    }

    /// Winner of the trick, or `None` while the trick is empty.
    ///
    /// Highest trump if any trump was played; otherwise the highest card of the led suit. A card
    /// that is neither trump nor the led suit can never win, whatever its rank. The winner leads
    /// the next trick (AC-16).
    pub fn winner(&self, trump: Option<Suit>) -> Option<Seat> {
        let mut plays = self.plays.iter();
        let first = plays.next()?;
        let mut winner = first;
        for played in plays {
            if beats(played.card, winner.card, first.card.suit, trump) {
                winner = played;
            }
        }
        Some(winner.seat)
    }
}

/// Trick strength: a trump beats anything, two trumps compare by rank, otherwise only the led
/// suit competes and off-suit cards lose to it. Equal cards keep the earlier play (`Trick::play`
/// never enforces a unique deck, so ties stay well defined).
fn beats(candidate: Card, best: Card, led: Suit, trump: Option<Suit>) -> bool {
    let (candidate_trump, best_trump) = (Some(candidate.suit) == trump, Some(best.suit) == trump);
    if candidate_trump != best_trump {
        return candidate_trump;
    }
    if candidate_trump {
        return candidate.rank > best.rank;
    }
    candidate.suit == led && (best.suit != led || candidate.rank > best.rank)
}

/// AC-15: the cards a seat may legally play. Following the led suit is mandatory when able,
/// otherwise every card is playable. `None` means this seat is leading, so everything is legal.
pub fn legal_cards(hand: &[Card], led_suit: Option<Suit>) -> Vec<Card> {
    match led_suit {
        Some(suit) if hand.iter().any(|card| card.suit == suit) => hand
            .iter()
            .copied()
            .filter(|card| card.suit == suit)
            .collect(),
        _ => hand.to_vec(),
    }
}

/// AC-15 for a single card; agreement with `legal_cards` is tested. Ownership of the card is the
/// caller's concern (the hand is passed in, the card may come from the wire).
pub fn is_legal(hand: &[Card], led_suit: Option<Suit>, card: Card) -> bool {
    match led_suit {
        Some(suit) => card.suit == suit || !hand.iter().any(|held| held.suit == suit),
        None => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::card::Rank;

    fn card(rank: Rank, suit: Suit) -> Card {
        Card::new(rank, suit)
    }

    #[test]
    fn ac15_follows_the_led_suit_when_able() {
        let hand = [
            card(Rank::Nine, Suit::Hearts),
            card(Rank::Two, Suit::Hearts),
            card(Rank::Ace, Suit::Spades),
        ];
        assert_eq!(
            legal_cards(&hand, Some(Suit::Hearts)),
            [
                card(Rank::Nine, Suit::Hearts),
                card(Rank::Two, Suit::Hearts)
            ]
        );
        assert!(is_legal(
            &hand,
            Some(Suit::Hearts),
            card(Rank::Two, Suit::Hearts)
        ));
        assert!(!is_legal(
            &hand,
            Some(Suit::Hearts),
            card(Rank::Ace, Suit::Spades)
        ));
    }

    #[test]
    fn ac15_a_void_player_may_play_anything() {
        let hand = [
            card(Rank::Two, Suit::Clubs),
            card(Rank::Ace, Suit::Diamonds),
        ];
        assert_eq!(legal_cards(&hand, Some(Suit::Hearts)), hand);
        assert!(hand.iter().all(|&c| is_legal(&hand, Some(Suit::Hearts), c)));
    }

    #[test]
    fn ac15_leading_a_trick_allows_any_card() {
        let hand = [
            card(Rank::Two, Suit::Clubs),
            card(Rank::Ace, Suit::Diamonds),
        ];
        assert_eq!(legal_cards(&hand, None), hand);
        assert!(hand.iter().all(|&c| is_legal(&hand, None, c)));
    }

    #[test]
    fn ac16_highest_trump_wins() {
        let mut trick = Trick::new();
        trick.play(Seat::South, card(Rank::Ace, Suit::Spades));
        trick.play(Seat::East, card(Rank::Three, Suit::Hearts));
        trick.play(Seat::North, card(Rank::King, Suit::Spades));
        trick.play(Seat::West, card(Rank::Four, Suit::Hearts));
        assert_eq!(trick.winner(Some(Suit::Hearts)), Some(Seat::West));
        assert_eq!(trick.winner(None), Some(Seat::South));
    }

    #[test]
    fn ac16_off_suit_non_trump_loses_however_high() {
        let mut trick = Trick::new();
        trick.play(Seat::South, card(Rank::Two, Suit::Clubs));
        trick.play(Seat::East, card(Rank::Ace, Suit::Diamonds));
        trick.play(Seat::North, card(Rank::Three, Suit::Clubs));
        trick.play(Seat::West, card(Rank::King, Suit::Spades));
        assert_eq!(trick.winner(Some(Suit::Hearts)), Some(Seat::North));
        assert_eq!(trick.winner(None), Some(Seat::North));
    }

    #[test]
    fn ac16_led_card_wins_when_no_trump_is_played() {
        let mut trick = Trick::new();
        trick.play(Seat::South, card(Rank::Queen, Suit::Diamonds));
        trick.play(Seat::East, card(Rank::Ace, Suit::Clubs));
        trick.play(Seat::North, card(Rank::Two, Suit::Diamonds));
        trick.play(Seat::West, card(Rank::King, Suit::Hearts));
        assert_eq!(trick.winner(Some(Suit::Spades)), Some(Seat::South));
        assert_eq!(trick.winner(None), Some(Seat::South));
    }

    #[test]
    fn ac16_trump_led_is_resolved_by_rank_of_that_suit() {
        let mut trick = Trick::new();
        trick.play(Seat::South, card(Rank::Ten, Suit::Hearts));
        trick.play(Seat::East, card(Rank::Ace, Suit::Hearts));
        trick.play(Seat::North, card(Rank::Ace, Suit::Clubs));
        trick.play(Seat::West, card(Rank::Two, Suit::Clubs));
        assert_eq!(trick.winner(Some(Suit::Hearts)), Some(Seat::East));
    }

    #[test]
    fn a_single_card_wins_and_an_empty_trick_has_no_winner() {
        let mut trick = Trick::new();
        assert_eq!(trick.winner(None), None);
        assert_eq!(trick.led_suit(), None);
        assert_eq!(trick.led_by(), None);
        assert!(trick.play(Seat::West, card(Rank::Two, Suit::Clubs)));
        assert_eq!(trick.led_by(), Some(Seat::West));
        assert_eq!(trick.led_suit(), Some(Suit::Clubs));
        assert_eq!(trick.winner(None), Some(Seat::West));
    }

    #[test]
    fn a_trick_never_accepts_a_fifth_card() {
        let mut trick = Trick::new();
        for seat in Seat::ALL {
            assert!(trick.play(seat, card(Rank::Two, Suit::Clubs)));
        }
        assert!(!trick.play(Seat::South, card(Rank::Ace, Suit::Spades)));
        assert_eq!(trick.plays().len(), SEATS);
    }
}
