//! Seats, teams and turn order (AC-17).
//!
//! `South` is the human (bottom of the board), `East` the opponent on the screen's right,
//! `North` the partner (top) and `West` the opponent on the left. Play is **anticlockwise**, so
//! `next()` visits South → East → North → West → South.

use std::fmt;

use serde::{Deserialize, Serialize};

/// Number of seats in a trick. Every trick-taking game in scope has four.
pub const SEATS: usize = 4;

/// A seat at the table, in play order.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Seat {
    South,
    East,
    North,
    West,
}

impl Seat {
    pub const ALL: [Seat; SEATS] = [Seat::South, Seat::East, Seat::North, Seat::West];

    /// The next seat in anticlockwise play (AC-17); `West` wraps to `South`.
    pub const fn next(self) -> Self {
        match self {
            Seat::South => Seat::East,
            Seat::East => Seat::North,
            Seat::North => Seat::West,
            Seat::West => Seat::South,
        }
    }

    /// The seat opposite: same team, two places around the table.
    pub const fn partner(self) -> Self {
        self.next().next()
    }

    pub const fn team(self) -> Team {
        match self {
            Seat::South | Seat::North => Team::A,
            Seat::East | Seat::West => Team::B,
        }
    }
}

impl fmt::Display for Seat {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Seat::South => "south",
            Seat::East => "east",
            Seat::North => "north",
            Seat::West => "west",
        })
    }
}

/// The two fixed partnerships: {South, North} and {East, West}. Discriminants index score arrays.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Team {
    A = 0,
    B = 1,
}

impl Team {
    pub const ALL: [Team; 2] = [Team::A, Team::B];

    /// Index into `[u8; 2]` score/trick arrays.
    pub const fn index(self) -> usize {
        self as usize
    }
}

impl fmt::Display for Team {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Team::A => "A",
            Team::B => "B",
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ac17_next_walks_anticlockwise_and_wraps() {
        assert_eq!(
            [
                Seat::South.next(),
                Seat::East.next(),
                Seat::North.next(),
                Seat::West.next(),
            ],
            [Seat::East, Seat::North, Seat::West, Seat::South]
        );
        let mut seat = Seat::South;
        for _ in 0..SEATS {
            seat = seat.next();
        }
        assert_eq!(seat, Seat::South, "four steps return to the same seat");
    }

    #[test]
    fn ac17_partner_sits_opposite_and_shares_the_team() {
        for seat in Seat::ALL {
            let partner = seat.partner();
            assert_ne!(partner, seat);
            assert_eq!(partner.partner(), seat);
            assert_eq!(partner.team(), seat.team());
            assert_eq!(seat.team(), partner.team());
        }
        assert_eq!(Seat::South.partner(), Seat::North);
        assert_eq!(Seat::East.partner(), Seat::West);
    }

    #[test]
    fn ac17_adjacent_seats_are_opponents() {
        for seat in Seat::ALL {
            assert_ne!(seat.next().team(), seat.team());
        }
        assert_eq!(Seat::South.team(), Team::A);
        assert_eq!(Seat::North.team(), Team::A);
        assert_eq!(Seat::East.team(), Team::B);
        assert_eq!(Seat::West.team(), Team::B);
    }

    #[test]
    fn team_discriminants_index_score_arrays() {
        assert_eq!(Seat::South.team().index(), 0);
        assert_eq!(Seat::East.team().index(), 1);
    }

    #[test]
    fn wire_shape_is_lowercase() {
        let json = |value: &Seat| match serde_json::to_string(value) {
            Ok(text) => text,
            Err(error) => panic!("serialising {value:?} failed: {error}"),
        };
        assert_eq!(json(&Seat::East), r#""east""#);
        assert_eq!(json(&Seat::North), r#""north""#);
        assert_eq!(Team::B.to_string(), "B");
    }
}
