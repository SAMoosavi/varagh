//! Pasur deal and match scoring (Chogan reference, spec decision 7).
//!
//! Per seat: 7 for the clubs majority (7 of 13 wins, no tie), 3 for 10♦, 2 for 2♣, 1 per ace,
//! 1 per jack and 5 per sur. Totals accumulate; reaching 62 ends the match with the higher total.

use serde::{Deserialize, Serialize};

use crate::core::card::{Card, Rank, Suit};
use crate::pasur::rules::{card_points, is_jack, is_ten_of_diamonds, is_two_of_clubs};
use crate::pasur::SEATS;

/// One seat's deal breakdown, carried in the deal summary.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct DealScore {
    pub clubs: u8,
    pub club_points: u8,
    pub aces: u8,
    pub jacks: u8,
    pub two_club_points: u8,
    pub ten_diamond_points: u8,
    pub surs: u8,
    pub sur_points: u16,
    pub total: u16,
    /// Cards captured this deal, for the summary.
    pub cards: u8,
}

/// Scores one finished deal from each seat's captured cards and sur count.
pub fn score(caps: &[Vec<Card>; SEATS], surs: [u8; SEATS]) -> [DealScore; SEATS] {
    std::array::from_fn(|seat| {
        let cards = &caps[seat];
        let clubs = cards.iter().filter(|card| card.suit == Suit::Clubs).count() as u8;
        let club_points = if clubs >= 7 { 7 } else { 0 };
        let aces = cards.iter().filter(|card| card.rank == Rank::Ace).count() as u8;
        let jacks = cards.iter().filter(|card| is_jack(**card)).count() as u8;
        let two_club_points = if cards.iter().any(|card| is_two_of_clubs(*card)) {
            2
        } else {
            0
        };
        let ten_diamond_points = if cards.iter().any(|card| is_ten_of_diamonds(*card)) {
            3
        } else {
            0
        };
        let sur_points = u16::from(surs[seat]) * 5;
        let total = u16::from(club_points)
            + u16::from(aces)
            + u16::from(jacks)
            + u16::from(two_club_points)
            + u16::from(ten_diamond_points)
            + sur_points;
        DealScore {
            clubs,
            club_points,
            aces,
            jacks,
            two_club_points,
            ten_diamond_points,
            surs: surs[seat],
            sur_points,
            total,
            cards: cards.len() as u8,
        }
    })
}

/// The match winner after a deal, or `None` while the match continues.
///
/// Either seat reaching `target` ends the match with the higher total winning; level totals at or
/// above the target play another deal (spec decision 7).
pub fn match_winner(scores: [u16; SEATS], target: u16) -> Option<u8> {
    if scores.iter().all(|points| *points < target) {
        return None;
    }
    if scores[0] == scores[1] {
        return None;
    }
    Some(u8::from(scores[1] > scores[0]))
}

/// A single captured card's immediate point value (the bot heuristic's `pointsOf` per card).
pub fn points_of(cards: &[Card]) -> f64 {
    cards.iter().map(|card| f64::from(card_points(*card))).sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cap(rank: Rank, suit: Suit) -> Card {
        Card::new(rank, suit)
    }

    #[test]
    fn clubs_majority_is_seven_only_from_seven_up() {
        let seven: Vec<Card> = [
            Rank::Two,
            Rank::Three,
            Rank::Four,
            Rank::Five,
            Rank::Six,
            Rank::Seven,
            Rank::Eight,
        ]
        .into_iter()
        .map(|rank| cap(rank, Suit::Clubs))
        .collect();
        let six = seven[..6].to_vec();
        let scores = score(&[seven.clone(), Vec::new()], [0, 0]);
        assert_eq!(scores[0].clubs, 7);
        assert_eq!(scores[0].club_points, 7);
        let scores = score(&[six, Vec::new()], [0, 0]);
        assert_eq!(scores[0].clubs, 6);
        assert_eq!(scores[0].club_points, 0, "six clubs is not a majority");
    }

    #[test]
    fn specials_aces_jacks_and_surs_sum_per_seat() {
        let caps = [
            vec![
                cap(Rank::Two, Suit::Clubs),    // 2
                cap(Rank::Ten, Suit::Diamonds), // 3
                cap(Rank::Ace, Suit::Hearts),   // 1
                cap(Rank::Ace, Suit::Spades),   // 1
                cap(Rank::Jack, Suit::Hearts),  // 1
                cap(Rank::Seven, Suit::Clubs),  // club count only
                cap(Rank::Eight, Suit::Clubs),
                cap(Rank::Nine, Suit::Clubs),
                cap(Rank::Ten, Suit::Clubs),
                cap(Rank::Jack, Suit::Clubs),
                cap(Rank::Queen, Suit::Clubs),
                cap(Rank::King, Suit::Clubs),
            ],
            vec![cap(Rank::Jack, Suit::Spades), cap(Rank::Ace, Suit::Clubs)],
        ];
        let scores = score(&caps, [2, 1]);
        assert_eq!(scores[0].clubs, 8);
        assert_eq!(scores[0].club_points, 7);
        assert_eq!(scores[0].aces, 2);
        assert_eq!(scores[0].jacks, 2);
        assert_eq!(scores[0].two_club_points, 2);
        assert_eq!(scores[0].ten_diamond_points, 3);
        assert_eq!(scores[0].sur_points, 10);
        assert_eq!(scores[0].total, 7 + 2 + 2 + 2 + 3 + 10);
        assert_eq!(scores[1].clubs, 1);
        assert_eq!(scores[1].aces, 1);
        assert_eq!(scores[1].jacks, 1);
        assert_eq!(scores[1].sur_points, 5);
        assert_eq!(scores[1].total, 1 + 1 + 5);
    }

    #[test]
    fn match_ends_at_62_with_higher_total_and_plays_another_deal_when_level() {
        assert_eq!(match_winner([61, 61], 62), None, "nobody reached 62");
        assert_eq!(match_winner([62, 61], 62), Some(0), "first to 62 leads");
        assert_eq!(match_winner([61, 62], 62), Some(1));
        assert_eq!(
            match_winner([62, 62], 62),
            None,
            "level totals at the target play another deal"
        );
        assert_eq!(match_winner([63, 62], 62), Some(0));
        assert_eq!(
            match_winner([70, 71], 62),
            Some(1),
            "the higher total wins even when both crossed the target"
        );
    }
}
