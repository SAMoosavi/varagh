//! Shelem hand and match scoring (plan D4, AC-21…AC-23, AC-26).
//!
//! The bid is a floor, never a bonus: a made contract scores what it made, a failed one scores 0,
//! and the opponents always keep what they made. A slam (all thirteen tricks, the discard included)
//! pays 330 instead. No doubling in v1.

use crate::core::card::{Card, Rank};
use crate::core::seat::{Seat, Team};

/// Card points: ace 10, ten 10, five 5, everything else 0 (AC-21). Each trick adds 5 more, so the
/// whole hand is 165 points.
pub fn card_points(card: Card) -> u16 {
    match card.rank {
        Rank::Ace | Rank::Ten => 10,
        Rank::Five => 5,
        _ => 0,
    }
}

/// One hand's award and how it was won (AC-22, AC-23).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HandScore {
    /// The hand's points per team, `[team A, team B]`; they always sum to 165 unless it was a slam.
    pub points: [u16; 2],
    /// The declarer team reached its bid.
    pub made: bool,
    /// The declarer team took all thirteen tricks (AC-23).
    pub slam: bool,
}

/// Scores one finished hand (AC-22, AC-23).
///
/// `card_points` and `tricks_won` include the discard's first trick, so a team's raw total is
/// `card_points + 5 × tricks` and the two raws sum to 165. A slam pays 330–0.
pub fn score_hand(
    card_points: [u16; 2],
    tricks_won: [u8; 2],
    declarer: Seat,
    bid: u16,
) -> HandScore {
    let team = declarer.team().index();
    let other = 1 - team;

    let raw = [
        card_points[0] + 5 * u16::from(tricks_won[0]),
        card_points[1] + 5 * u16::from(tricks_won[1]),
    ];
    if tricks_won[team] == 13 {
        let mut points = [0, 0];
        points[team] = 330;
        return HandScore {
            points,
            made: true,
            slam: true,
        };
    }

    let made = raw[team] >= bid;
    let mut points = [0, 0];
    points[other] = raw[other];
    points[team] = if made { raw[team] } else { 0 };
    HandScore {
        points,
        made,
        slam: false,
    }
}

/// Who won the match after this hand, or `None` while nobody has reached the target (AC-26).
///
/// A hand's two awards always differ (a made hand splits 165, a failed one gives the declarer 0 and
/// the opponents at least a trick, a slam is 330–0), so an exact tie on the final hand is broken by
/// its higher award — the rule signed off at Gate 2. The only way both can be equal is a hand that
/// was never played; that returns `None` rather than inventing a winner.
pub fn match_winner(scores: [u16; 2], award: [u16; 2], target: u16) -> Option<Team> {
    if scores[0] < target && scores[1] < target {
        return None;
    }
    let higher = |a: u16, b: u16| if a > b { Some(Team::A) } else { None };
    if scores[0] != scores[1] {
        return higher(scores[0], scores[1]).or(Some(Team::B));
    }
    if award[0] != award[1] {
        return higher(award[0], award[1]).or(Some(Team::B));
    }
    None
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
        let total: u16 = Rank::ALL
            .iter()
            .flat_map(|rank| Suit::ALL.iter().map(move |suit| Card::new(*rank, *suit)))
            .map(card_points)
            .sum();
        assert_eq!(total, 100, "four aces, four tens, four fives");
        assert_eq!(total + 5 * 13, 165, "thirteen tricks of five");
    }

    #[test]
    fn ac22_the_bid_is_a_floor_a_failure_scores_zero_and_opponents_keep_their_raw() {
        // Made above the bid: declarer 90 + 5×10 = 140, opponents 10 + 5×3 = 25.
        let above = score_hand([90, 10], [10, 3], Seat::South, 100);
        assert_eq!(above.points, [140, 25]);
        assert!(above.made && !above.slam);

        // Made exactly the bid: 75 + 40 = 115.
        let exactly = score_hand([75, 25], [8, 5], Seat::South, 115);
        assert_eq!(exactly.points, [115, 50]);
        assert!(exactly.made);

        // Failed: the declarer's raw is 65 + 30 = 95 < 100 and scores 0; the opponents keep 70.
        let failed = score_hand([65, 35], [6, 7], Seat::South, 100);
        assert_eq!(failed.points, [0, 70]);
        assert!(!failed.made);

        // The same hand from the other side of the table: team B is the declarer.
        let other = score_hand([65, 35], [6, 7], Seat::East, 100);
        assert_eq!(other.points, [95, 0], "team A keeps 65 + 5×6");
        assert!(!other.made);
    }

    #[test]
    fn ac23_taking_every_trick_is_a_slam_worth_330_to_nothing() {
        let slam = score_hand([100, 0], [13, 0], Seat::South, 165);
        assert_eq!(slam.points, [330, 0]);
        assert!(slam.made && slam.slam);

        let other = score_hand([0, 100], [0, 13], Seat::West, 120);
        assert_eq!(other.points, [0, 330]);
        assert!(other.made && other.slam);
    }

    #[test]
    fn ac22_every_made_hand_puts_exactly_165_points_on_the_table() {
        // Raw totals always sum to 165, so a made hand's two rows add up to 165; a failed one
        // drops the declarer's raw and leaves the opponents theirs.
        for declarer_tricks in 1..=12u8 {
            let declared = score_hand(
                [50, 50],
                [declarer_tricks, 13 - declarer_tricks],
                Seat::South,
                100,
            );
            let raw = 50 + 5 * u16::from(declarer_tricks);
            if raw >= 100 {
                assert!(declared.made);
                assert_eq!(declared.points[0] + declared.points[1], 165);
            } else {
                assert!(!declared.made);
                assert_eq!(declared.points[0], 0);
                assert_eq!(declared.points[1], 165 - raw);
            }
        }
    }

    #[test]
    fn ac26_the_match_ends_at_the_target_and_the_higher_total_wins() {
        assert_eq!(match_winner([1100, 1000], [165, 0], 1200), None);
        assert_eq!(match_winner([1200, 1000], [165, 0], 1200), Some(Team::A));
        assert_eq!(match_winner([1000, 1200], [0, 165], 1200), Some(Team::B));
    }

    #[test]
    fn ac26_both_over_the_target_is_decided_by_the_total_then_by_the_final_hand() {
        // Both crossed 1200 on this hand: the higher total wins, not the higher award.
        assert_eq!(match_winner([1300, 1205], [100, 65], 1200), Some(Team::A));
        assert_eq!(match_winner([1205, 1300], [100, 65], 1200), Some(Team::B));
        // Equal totals: the final hand's higher award decides (the signed-off tie-break).
        assert_eq!(match_winner([1250, 1250], [120, 45], 1200), Some(Team::A));
        assert_eq!(match_winner([1250, 1250], [45, 120], 1200), Some(Team::B));
        // An unplayed hand cannot break a tie; no winner is invented.
        assert_eq!(match_winner([1250, 1250], [0, 0], 1200), None);
    }
}
