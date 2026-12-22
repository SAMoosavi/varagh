//! Game-neutral bot support (plan D5): the observation view, card reasoning and level brains each
//! game's own policies are built from. Nothing here names a game or reads a game's state.

use crate::core::card::{Card, Suit};
use crate::core::seat::Seat;
use crate::core::trick::TrickView;
use crate::core::trick::{PlayedCard, Trick};
use crate::rng::Rng;

pub(crate) mod easy;
pub(crate) mod hard;
pub(crate) mod normal;
pub(crate) mod search;

/// What a game's observation gives the shared card reasoning, without its own extra fields.
pub(crate) trait Sight {
    fn seat(&self) -> Seat;
    fn hand(&self) -> &[Card];
    fn trick(&self) -> Option<&TrickView>;
    fn played(&self) -> &[PlayedCard];
    fn trump(&self) -> Option<Suit>;
    fn hand_counts(&self) -> [u8; 4];
}

/// Presentation time for one decision, in `350..=1500` ms (AC-32, assumption A7).
///
/// Engine-owned so it is testable over 10⁴ samples in Rust, and a pure function of the decision's
/// address, so a repeated `bot_turn` never changes how long the UI waits.
pub fn think_ms(seed: u64, seq: u32, seat: Seat) -> u16 {
    const FLOOR: u16 = 350;
    const CEILING: u16 = 1_500;
    let span = u64::from(CEILING - FLOOR + 1);
    FLOOR + Rng::derive(seed, seq, seat).below(span) as u16
}

// --- Card reasoning shared by the policy levels ---------------------------------------------

/// Strength 0..=12 (Two..Ace): `Rank`'s declaration order is its strength order (AC-16).
pub(crate) fn strength(card: Card) -> u8 {
    card.rank as u8
}

/// Cards held per suit, indexed by `Suit as usize`.
pub(crate) fn suit_lengths(hand: &[Card]) -> [u8; 4] {
    let mut lengths = [0u8; 4];
    for card in hand {
        lengths[card.suit as usize] = lengths[card.suit as usize].saturating_add(1);
    }
    lengths
}

/// The strongest rank held in `suit`, or 0 when void (`strength` starts at 0, so a held Two wins).
pub(crate) fn top_strength(hand: &[Card], suit: Suit) -> u8 {
    hand.iter()
        .filter(|card| card.suit == suit)
        .map(|card| strength(*card).saturating_add(1))
        .max()
        .unwrap_or(0)
}

/// True while this seat opens the trick: `trick` is `None` until the first card lands.
pub(crate) fn is_leading<O: Sight + ?Sized>(obs: &O) -> bool {
    obs.trick().is_none_or(|trick| trick.plays.is_empty())
}

/// The current trick as the core `Trick`, so a policy reuses the engine's resolution instead of
/// re-deriving "highest trump, else highest of the led suit" (AC-16).
pub(crate) fn trick_in_play<O: Sight + ?Sized>(obs: &O) -> Trick {
    let mut trick = Trick::new();
    if let Some(view) = obs.trick() {
        for (seat, card) in &view.plays {
            trick.play(*seat, *card);
        }
    }
    trick
}

pub(crate) fn current_winner<O: Sight + ?Sized>(obs: &O) -> Option<Seat> {
    trick_in_play(obs).winner(obs.trump())
}

/// Would this card take the trick if played now? Only used before the card is committed.
pub(crate) fn wins_with<O: Sight + ?Sized>(obs: &O, card: Card) -> bool {
    let mut trick = trick_in_play(obs);
    trick.play(obs.seat(), card);
    trick.winner(obs.trump()) == Some(obs.seat())
}

/// Lower is cheaper: any non-trump card before any trump, and a lower rank before a higher one.
pub(crate) fn cheapness(card: Card, trump: Option<Suit>) -> u16 {
    let rank = u16::from(strength(card));
    if Some(card.suit) == trump {
        16 + rank
    } else {
        rank
    }
}

pub(crate) fn lowest(legal: &[Card], trump: Option<Suit>) -> Option<Card> {
    legal
        .iter()
        .copied()
        .min_by_key(|card| cheapness(*card, trump))
}

/// Lead high from the shortest suit: it is the suit that becomes a ruff once it runs out.
pub(crate) fn shortest_suit_highest<O: Sight + ?Sized>(
    obs: &O,
    candidates: &[Card],
) -> Option<Card> {
    let lengths = suit_lengths(obs.hand());
    candidates
        .iter()
        .copied()
        .min_by_key(|card| (lengths[card.suit as usize], u8::MAX - strength(*card)))
}

/// The card that names the trump when a game leaves trump unset until the first lead: the top card
/// of the side's longest and strongest suit.
pub(crate) fn name_trump<O: Sight + ?Sized>(obs: &O, legal: &[Card]) -> Option<Card> {
    let lengths = suit_lengths(obs.hand());
    legal.iter().copied().max_by_key(|card| {
        (
            lengths[card.suit as usize],
            top_strength(obs.hand(), card.suit),
            strength(*card),
        )
    })
}

/// Last resort so no policy has a panicking path: a seat on turn always holds a legal card
/// (AC-23), so this fallback is unreachable in play.
pub(crate) fn any_card<O: Sight + ?Sized>(obs: &O, legal: &[Card]) -> Card {
    legal
        .first()
        .or_else(|| obs.hand().first())
        .copied()
        .unwrap_or(Card::new(crate::core::card::Rank::Two, Suit::Clubs))
}
