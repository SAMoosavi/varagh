//! The passing direction for a hand (AC-3): hand 1 right, hand 2 left, hand 3 across, hand 4 no
//! pass, repeating every four hands.
//!
//! "Right" is table order, not intuition. `Seat` is listed South → East → North → West, the board
//! draws it that way and `src/game/seats.ts` calls east the opponent on the right and west the one
//! on the left, so the seat on `seat`'s right is `seat.next()`.

use serde::{Deserialize, Serialize};

use crate::core::seat::Seat;

/// Where a seat's three cards go this hand; an absent entry means this hand has no pass (AC-3).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PassDirection {
    Right,
    Left,
    Across,
}

/// The cycle, indexed by `hand_no % 4`: hand 1 is entry 1, hand 4 is entry 0 (AC-3). One table, so
/// the order cannot drift between the direction and its test.
const CYCLE: [Option<PassDirection>; 4] = [
    None,
    Some(PassDirection::Right),
    Some(PassDirection::Left),
    Some(PassDirection::Across),
];

/// Hands 1–3 pass and hand 4 does not; hand 5 is hand 1 again (AC-3).
pub fn direction(hand_no: u16) -> Option<PassDirection> {
    CYCLE[usize::from(hand_no % 4)]
}

impl PassDirection {
    /// The seat one step this way: right and left are `next()` and three `next()`s because the
    /// table's list order is the board's order, and across is the seat opposite (AC-3).
    pub fn target(self, seat: Seat) -> Seat {
        match self {
            PassDirection::Right => seat.next(),
            PassDirection::Left => seat.next().next().next(),
            PassDirection::Across => seat.partner(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ac3_hands_pass_right_left_across_then_not_and_the_cycle_restarts() {
        assert_eq!(
            [
                direction(1),
                direction(2),
                direction(3),
                direction(4),
                direction(5),
                direction(6),
                direction(7),
                direction(8),
            ],
            [
                Some(PassDirection::Right),
                Some(PassDirection::Left),
                Some(PassDirection::Across),
                None,
                Some(PassDirection::Right),
                Some(PassDirection::Left),
                Some(PassDirection::Across),
                None,
            ],
            "hand 5 starts the cycle again"
        );
        for hand in 1..=12u16 {
            assert_eq!(direction(hand), direction(hand + 4), "hand {hand} + 4");
        }
    }

    #[test]
    fn ac3_right_is_east_from_south_and_left_is_west_for_every_seat() {
        // The names the board uses (`src/game/seats.ts`): south sits at the bottom, east is the
        // opponent on the right and west the one on the left.
        assert_eq!(PassDirection::Right.target(Seat::South), Seat::East);
        assert_eq!(PassDirection::Left.target(Seat::South), Seat::West);
        assert_eq!(PassDirection::Across.target(Seat::South), Seat::North);
        for seat in Seat::ALL {
            assert_eq!(
                PassDirection::Right.target(PassDirection::Left.target(seat)),
                seat,
                "left and right are reverse turns of the same table"
            );
            assert_eq!(PassDirection::Across.target(seat), seat.partner());
            assert_ne!(PassDirection::Right.target(seat), seat);
            assert_ne!(PassDirection::Left.target(seat), seat);
        }
    }
}
