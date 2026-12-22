//! Hand scoring (AC-20, research line 36).
//!
//! Three outcomes and nothing else: a normal win is 1 point, the hākem's team taking every trick
//! (7-0) is 2 and called kot, the opponents taking every trick is 3 and called hākem-koti. Both
//! 7-0 cases look identical to "a team has seven and the other has none", so the label and the
//! points both depend on *who* had seven — the bug this function exists to prevent.

use serde::{Deserialize, Serialize};

use crate::core::seat::Team;
use crate::hokm::state::TRICKS_TO_WIN_HAND;

/// Kot labels (AC-20): the hâkem's team took every trick, or the opponents took seven first.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kot {
    Kot,
    HakemKoti,
}

/// Points for each team (indexed like `tricks_won`) and the kot label, if any.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HandScore {
    pub points: [u8; 2],
    pub kot: Option<Kot>,
}

/// `tricks` is indexed by team; `hakem_team` is the side that called trump this hand.
pub fn score_hand(tricks: [u8; 2], hakem_team: Team) -> HandScore {
    let hakem = hakem_team.index();
    let opponents = 1 - hakem;
    let win = TRICKS_TO_WIN_HAND;

    if tricks[hakem] == win && tricks[opponents] == 0 {
        return HandScore {
            points: gain(hakem, 2),
            kot: Some(Kot::Kot),
        };
    }
    if tricks[opponents] == win && tricks[hakem] == 0 {
        return HandScore {
            points: gain(opponents, 3),
            kot: Some(Kot::HakemKoti),
        };
    }
    let winner = if tricks[hakem] == win {
        hakem
    } else {
        opponents
    };
    HandScore {
        points: gain(winner, 1),
        kot: None,
    }
}

fn gain(team: usize, points: u8) -> [u8; 2] {
    let mut points_by_team = [0, 0];
    points_by_team[team] = points;
    points_by_team
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ac20_a_normal_win_scores_one_to_either_team() {
        assert_eq!(
            score_hand([7, 3], Team::A),
            HandScore {
                points: [1, 0],
                kot: None
            }
        );
        assert_eq!(
            score_hand([2, 7], Team::A),
            HandScore {
                points: [0, 1],
                kot: None
            }
        );
    }

    #[test]
    fn ac20_seven_nil_by_the_hakem_is_kot_and_two_points() {
        assert_eq!(
            score_hand([7, 0], Team::A),
            HandScore {
                points: [2, 0],
                kot: Some(Kot::Kot)
            }
        );
    }

    #[test]
    fn ac20_seven_nil_against_the_hakem_is_hakem_koti_and_three_points() {
        assert_eq!(
            score_hand([0, 7], Team::A),
            HandScore {
                points: [0, 3],
                kot: Some(Kot::HakemKoti)
            }
        );
        // The same trick counts from the other side: team B called trump and lost 7-0, so the
        // three points go to team A.
        assert_eq!(
            score_hand([7, 0], Team::B),
            HandScore {
                points: [3, 0],
                kot: Some(Kot::HakemKoti)
            }
        );
    }

    #[test]
    fn ac20_seven_six_is_never_a_kot() {
        assert_eq!(
            score_hand([7, 6], Team::A),
            HandScore {
                points: [1, 0],
                kot: None
            }
        );
    }
}
