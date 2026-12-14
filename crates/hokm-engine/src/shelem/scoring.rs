//! Shelem scoring cells (plan D4, AC-21…AC-23). `score_hand` itself lands with T4; the card values
//! are needed as soon as cards move, so they live here from T3.

use crate::core::card::{Card, Rank};

/// Card points: ace 10, ten 10, five 5, everything else 0 (AC-21). Each trick adds 5 more, so the
/// whole hand is 165 points.
pub fn card_points(card: Card) -> u16 {
    match card.rank {
        Rank::Ace | Rank::Ten => 10,
        Rank::Five => 5,
        _ => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::card::Suit;

    #[test]
    fn ac21_card_values_are_ten_ten_five_and_zero() {
        assert_eq!(card_points(Card::new(Rank::Ace, Suit::Spades)), 10);
        assert_eq!(card_points(Card::new(Rank::Ten, Suit::Hearts)), 10);
        assert_eq!(card_points(Card::new(Rank::Five, Suit::Clubs)), 5);
        for rank in [Rank::Two, Rank::King, Rank::Queen, Rank::Jack, Rank::Nine] {
            assert_eq!(card_points(Card::new(rank, Suit::Diamonds)), 0);
        }
    }

    #[test]
    fn ac21_the_whole_deck_is_165_points() {
        let total: u16 = crate::core::card::Rank::ALL
            .iter()
            .flat_map(|rank| Suit::ALL.iter().map(move |suit| Card::new(*rank, *suit)))
            .map(card_points)
            .sum();
        assert_eq!(total, 100, "four aces, four tens, four fives");
        assert_eq!(total + 5 * 13, 165, "thirteen tricks of five");
    }
}
