//! The passing direction for a hand (AC-3): hand 1 right, hand 2 left, hand 3 across, hand 4 no
//! pass, repeating every four hands.
//!
//! "Right" is table order, not intuition. `Seat` is listed South → East → North → West, the board
//! draws it that way and `src/game/seats.ts` calls east the opponent on the right and west the one
//! on the left, so the seat on `seat`'s right is `seat.next()`.

use crate::core::seat::Seat;

/// Where a seat's three cards go this hand; an absent entry means this hand has no pass.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Passing {
    Right,
    Left,
    Across,
}

/// The cycle, indexed by `hand_no % 4`: hand 1 is entry 1, hand 4 is entry 0 (AC-3). One table, so
/// the order cannot drift between the direction and its test.
const CYCLE: [Option<Passing>; 4] = [
    None,
    Some(Passing::Right),
    Some(Passing::Left),
    Some(Passing::Across),
];

/// Hands 1–3 pass and hand 4 does not; hand 5 is hand 1 again (AC-3).
pub fn direction(hand_no: u16) -> Option<Passing> {
    CYCLE[usize::from(hand_no % 4)]
}

impl Passing {
    /// The seat one step this way: right and left are `next()` and three `next()`s because the
    /// table's list order is the board's order, and across is the seat opposite (AC-3).
    pub fn target(self, seat: Seat) -> Seat {
        match self {
            Passing::Right => seat.next(),
            Passing::Left => seat.next().next().next(),
            Passing::Across => seat.partner(),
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
                Some(Passing::Right),
                Some(Passing::Left),
                Some(Passing::Across),
                None,
                Some(Passing::Right),
                Some(Passing::Left),
                Some(Passing::Across),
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
        assert_eq!(Passing::Right.target(Seat::South), Seat::East);
        assert_eq!(Passing::Left.target(Seat::South), Seat::West);
        assert_eq!(Passing::Across.target(Seat::South), Seat::North);
        for seat in Seat::ALL {
            assert_eq!(
                Passing::Right.target(Passing::Left.target(seat)),
                seat,
                "left and right are reverse turns of the same table"
            );
            assert_eq!(Passing::Across.target(seat), seat.partner());
            assert_ne!(Passing::Right.target(seat), seat);
            assert_ne!(Passing::Left.target(seat), seat);
        }
    }
}
