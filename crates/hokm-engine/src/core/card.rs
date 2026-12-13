//! Card value types shared by every trick-taking game (plan D2).
//!
//! Wire shape: `Suit` is lowercase (`"hearts"`), `Rank` is the printed glyph (`"2"` … `"A"`),
//! `Card` is `{"rank":"Q","suit":"hearts"}`. The frontend mirrors these strings; the engine never
//! renders a localized name (that is UI copy, not a rule).

use std::fmt;

use serde::{Deserialize, Serialize};

/// The four suits, in the engine's fixed iteration order.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Suit {
    Clubs,
    Diamonds,
    Hearts,
    Spades,
}

impl Suit {
    pub const ALL: [Suit; 4] = [Suit::Clubs, Suit::Diamonds, Suit::Hearts, Suit::Spades];

    /// Single-letter form used by `Card`'s debug notation (`Ah`, `10d`).
    const fn letter(self) -> char {
        match self {
            Suit::Clubs => 'c',
            Suit::Diamonds => 'd',
            Suit::Hearts => 'h',
            Suit::Spades => 's',
        }
    }
}

impl fmt::Display for Suit {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Suit::Clubs => "clubs",
            Suit::Diamonds => "diamonds",
            Suit::Hearts => "hearts",
            Suit::Spades => "spades",
        })
    }
}

/// Ranks in **strength order**: the declaration order is the comparison order, so `Two` is the
/// lowest and `Ace` the highest (research: A high, AC-16). Never reorder these variants.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum Rank {
    #[serde(rename = "2")]
    Two,
    #[serde(rename = "3")]
    Three,
    #[serde(rename = "4")]
    Four,
    #[serde(rename = "5")]
    Five,
    #[serde(rename = "6")]
    Six,
    #[serde(rename = "7")]
    Seven,
    #[serde(rename = "8")]
    Eight,
    #[serde(rename = "9")]
    Nine,
    #[serde(rename = "10")]
    Ten,
    #[serde(rename = "J")]
    Jack,
    #[serde(rename = "Q")]
    Queen,
    #[serde(rename = "K")]
    King,
    #[serde(rename = "A")]
    Ace,
}

impl Rank {
    pub const ALL: [Rank; 13] = [
        Rank::Two,
        Rank::Three,
        Rank::Four,
        Rank::Five,
        Rank::Six,
        Rank::Seven,
        Rank::Eight,
        Rank::Nine,
        Rank::Ten,
        Rank::Jack,
        Rank::Queen,
        Rank::King,
        Rank::Ace,
    ];

    /// Printed glyph, identical in both languages (card corners stay Latin, AC-12).
    pub const fn glyph(self) -> &'static str {
        match self {
            Rank::Two => "2",
            Rank::Three => "3",
            Rank::Four => "4",
            Rank::Five => "5",
            Rank::Six => "6",
            Rank::Seven => "7",
            Rank::Eight => "8",
            Rank::Nine => "9",
            Rank::Ten => "10",
            Rank::Jack => "J",
            Rank::Queen => "Q",
            Rank::King => "K",
            Rank::Ace => "A",
        }
    }
}

impl fmt::Display for Rank {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.glyph())
    }
}

/// One playing card. `Ord` sorts by rank then suit: a stable order for sorting and de-duplicating
/// collections, not a trick strength (trick comparison is per-suit, see `core::trick`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct Card {
    pub rank: Rank,
    pub suit: Suit,
}

impl Card {
    pub const fn new(rank: Rank, suit: Suit) -> Self {
        Self { rank, suit }
    }
}

/// Compact notation for logs and the simulation harness (`Ah`, `10d`), never for the UI.
impl fmt::Display for Card {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}{}", self.rank.glyph(), self.suit.letter())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn json<T: Serialize>(value: &T) -> String {
        serde_json::to_string(value).unwrap_or_else(|error| panic!("serialising failed: {error}"))
    }

    #[test]
    fn ac16_rank_order_puts_ace_high_and_two_low() {
        assert_eq!(Rank::ALL.len(), 13);
        assert!(Rank::ALL.windows(2).all(|pair| pair[0] < pair[1]));
        assert_eq!(Rank::ALL[0], Rank::Two);
        assert_eq!(Rank::ALL[12], Rank::Ace);
    }

    #[test]
    fn wire_shape_matches_the_typescript_mirror() {
        assert_eq!(json(&Suit::Hearts), r#""hearts""#);
        assert_eq!(json(&Rank::Queen), r#""Q""#);
        assert_eq!(json(&Rank::Ten), r#""10""#);
        assert_eq!(
            json(&Card::new(Rank::Queen, Suit::Hearts)),
            r#"{"rank":"Q","suit":"hearts"}"#
        );
        let parsed: Card =
            serde_json::from_str(r#"{"rank":"2","suit":"clubs"}"#).expect("valid card json");
        assert_eq!(parsed, Card::new(Rank::Two, Suit::Clubs));
    }

    #[test]
    fn display_is_compact_and_language_neutral() {
        assert_eq!(Card::new(Rank::Ace, Suit::Spades).to_string(), "As");
        assert_eq!(Card::new(Rank::Ten, Suit::Diamonds).to_string(), "10d");
        assert_eq!(Suit::Clubs.to_string(), "clubs");
    }
}
