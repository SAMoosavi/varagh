//! Bidel hand and match scoring (plan D5, AC-10…AC-13).
//!
//! A penalty card goes to the seat that took its trick: each heart is 1, the Queen of spades 13,
//! 26 in play per hand (AC-10). Taking all 26 is the moon: the shooter scores 0 and the other three
//! score 26 (AC-11). One function owns the hand's rules.

use crate::core::card::{Card, Rank, Suit};
use crate::core::seat::{Seat, SEATS};
use crate::core::trick::CompletedTrick;

/// All the penalty points in a hand: thirteen hearts and the Queen of spades.
const ALL_PENALTIES: u16 = 26;

/// A card's penalty value: a heart 1, Q♠ 13, everything else 0 (AC-10).
pub fn card_points(card: Card) -> u16 {
    if card.suit == Suit::Hearts {
        1
    } else if card.suit == Suit::Spades && card.rank == Rank::Queen {
        13
    } else {
        0
    }
}

/// One finished hand's four penalties and the moon shooter, if any (AC-10, AC-11).
pub fn score(tricks: &[CompletedTrick]) -> ([u16; SEATS], Option<Seat>) {
    let mut points = [0u16; SEATS];
    for trick in tricks {
        let gained: u16 = trick.plays.iter().map(|(_, card)| card_points(*card)).sum();
        points[trick.winner as usize] = points[trick.winner as usize].saturating_add(gained);
    }

    // A seat can hold 26 only by taking every penalty card: the hand holds exactly 26 in total, so
    // one seat on 26 is the moon (AC-11).
    match points.iter().position(|points| *points == ALL_PENALTIES) {
        Some(shooter) => (
            std::array::from_fn(|seat| if seat == shooter { 0 } else { ALL_PENALTIES }),
            Some(Seat::ALL[shooter]),
        ),
        None => (points, None),
    }
}

/// The four-seat penalty row for one hand: hearts, Q♠ and the moon rule (AC-10, AC-11).
pub fn hand(tricks: &[CompletedTrick]) -> [u16; SEATS] {
    score(tricks).0
}

/// Who wins the match after this hand, or `None` while no total has reached the target (AC-13).
///
/// Fewest total penalties wins. If the lowest total is shared, the seat with fewer penalties in
/// the final hand wins (spec, Tie); still equal, the match is drawn and no winner is named.
pub fn match_winner(totals: [u16; SEATS], hand: [u16; SEATS], target: u16) -> Option<Seat> {
    if totals.iter().all(|points| *points < target) {
        return None;
    }
    let lowest = *totals.iter().min()?;
    let mut tied: Vec<Seat> = Seat::ALL
        .into_iter()
        .filter(|seat| totals[*seat as usize] == lowest)
        .collect();
    if tied.len() > 1 {
        let fewest = tied.iter().map(|seat| hand[*seat as usize]).min()?;
        tied.retain(|seat| hand[*seat as usize] == fewest);
    }
    match tied.as_slice() {
        [winner] => Some(*winner),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn trick(winner: Seat, cards: &[(Seat, Card)]) -> CompletedTrick {
        CompletedTrick {
            plays: cards.to_vec(),
            winner,
        }
    }

    #[test]
    fn ac10_hearts_are_one_and_the_queen_of_spades_is_thirteen_to_the_trick_winner() {
        let queen = Card::new(Rank::Queen, Suit::Spades);
        let hearts: Vec<(Seat, Card)> = Rank::ALL
            .iter()
            .map(|rank| (Seat::South, Card::new(*rank, Suit::Hearts)))
            .collect();
        let tricks = vec![
            // The Q♠ was played by South but East took the trick: East scores 13.
            trick(Seat::East, &[(Seat::South, queen)]),
            // Two hearts played by two seats, won by West: West scores both.
            trick(Seat::West, &hearts[..2]),
            // A trick with no penalty card scores nothing.
            trick(
                Seat::North,
                &[(Seat::North, Card::new(Rank::Ace, Suit::Clubs))],
            ),
        ];
        assert_eq!(hand(&tricks), [0, 13, 0, 2]);
    }

    #[test]
    fn ac11_one_seat_taking_all_twenty_six_scores_zero_and_the_rest_twenty_six() {
        let mut tricks = Vec::new();
        for (index, rank) in Rank::ALL.iter().enumerate() {
            let heart = Card::new(*rank, Suit::Hearts);
            let mut plays = vec![(Seat::South, heart)];
            // The Queen of spades rides on the last heart's trick.
            if index == Rank::ALL.len() - 1 {
                plays.push((Seat::East, Card::new(Rank::Queen, Suit::Spades)));
            }
            tricks.push(trick(Seat::West, &plays));
        }
        let (points, moon) = score(&tricks);
        assert_eq!(points, [26, 26, 26, 0], "the shooter scores 0 (AC-11)");
        assert_eq!(moon, Some(Seat::West));
        assert_eq!(hand(&tricks), points);
    }

    #[test]
    fn ac13_the_match_ends_at_the_target_and_the_fewest_penalties_win() {
        assert_eq!(
            match_winner([90, 99, 80, 70], [6, 6, 7, 7], 100),
            None,
            "nobody has reached the target yet"
        );
        assert_eq!(
            match_winner([100, 90, 110, 120], [0; 4], 100),
            Some(Seat::East)
        );
        assert_eq!(
            match_winner([110, 90, 120, 70], [0; 4], 100),
            Some(Seat::West)
        );
        assert_eq!(
            match_winner([100, 110, 90, 120], [0; 4], 100),
            Some(Seat::North)
        );
    }

    #[test]
    fn ac13_equal_lowest_totals_are_broken_by_the_final_hand_and_a_true_tie_is_a_draw() {
        // South and East tie for the lowest total on 100; the final hand breaks it.
        let totals = [100, 100, 120, 130];
        assert_eq!(
            match_winner(totals, [5, 21, 0, 0], 100),
            Some(Seat::South),
            "the final-hand points break the tie"
        );
        assert_eq!(match_winner(totals, [21, 5, 0, 0], 100), Some(Seat::East));
        // Equal on the total and on the final hand: drawn, no winner named.
        assert_eq!(match_winner(totals, [5, 5, 16, 0], 100), None);
        // Three-way tie on the total: the final hand's fewest still picks one.
        assert_eq!(
            match_winner([100, 100, 100, 120], [4, 4, 2, 16], 100),
            Some(Seat::North)
        );
        // Three-way tie that the final hand cannot break is a draw.
        assert_eq!(match_winner([100, 100, 100, 120], [4, 4, 4, 14], 100), None);
    }
}
