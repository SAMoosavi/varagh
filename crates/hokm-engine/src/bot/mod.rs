//! Bot policies (plan D5; AC-25…AC-31).
//!
//! Zero-sized and stateless: everything a policy may know arrives in its `BotObservation` (own
//! hand plus public history) and a *derived* RNG. Nothing is remembered between decisions, so
//! polling `bot_turn` twice returns the same move and hard recounts the table from `played` on
//! every call instead of carrying a count across turns.

use crate::api::{BotObservation, Difficulty};
use crate::core::card::{Card, Rank, Suit};
use crate::core::seat::Seat;
use crate::core::trick::Trick;
use crate::rng::Rng;

mod bid;
pub mod bidel;
mod easy;
mod hard;
mod normal;
mod search;
mod strength;

pub use easy::Easy;
pub(crate) use hard::Counter;
pub use normal::Normal;
pub use search::Hard;

pub trait BotPolicy {
    fn call_trump(&self, obs: &BotObservation<'_>, rng: &mut Rng) -> Suit;
    fn choose(&self, obs: &BotObservation<'_>, legal: &[Card], rng: &mut Rng) -> Card;
    /// The bid this hand is worth, or `None` to pass (AC-29). `legal` is the engine's complete
    /// offer and `may_pass` its ruling, so a level chooses among offered values and never derives
    /// one (AC-9, AC-12).
    fn bid(
        &self,
        obs: &BotObservation<'_>,
        legal: &[u16],
        may_pass: bool,
        rng: &mut Rng,
    ) -> Option<u16>;
}

/// The policy a difficulty is played by. `Difficulty` lives in the match, so the label on screen
/// and the policy at the table cannot disagree (AC-25).
pub fn for_level(level: Difficulty) -> &'static dyn BotPolicy {
    match level {
        Difficulty::Easy => &Easy,
        Difficulty::Normal => &Normal,
        Difficulty::Hard => &Hard,
    }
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
pub(crate) fn is_leading(obs: &BotObservation<'_>) -> bool {
    obs.trick
        .as_ref()
        .is_none_or(|trick| trick.plays.is_empty())
}

/// The current trick as the core `Trick`, so a policy reuses the engine's resolution instead of
/// re-deriving "highest trump, else highest of the led suit" (AC-16).
pub(crate) fn trick_in_play(obs: &BotObservation<'_>) -> Trick {
    let mut trick = Trick::new();
    if let Some(view) = &obs.trick {
        for (seat, card) in &view.plays {
            trick.play(*seat, *card);
        }
    }
    trick
}

pub(crate) fn current_winner(obs: &BotObservation<'_>) -> Option<Seat> {
    trick_in_play(obs).winner(obs.trump)
}

/// Would this card take the trick if played now? Only used before the card is committed.
pub(crate) fn wins_with(obs: &BotObservation<'_>, card: Card) -> bool {
    let mut trick = trick_in_play(obs);
    trick.play(obs.seat, card);
    trick.winner(obs.trump) == Some(obs.seat)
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
pub(crate) fn shortest_suit_highest(obs: &BotObservation<'_>, candidates: &[Card]) -> Option<Card> {
    let lengths = suit_lengths(obs.hand);
    candidates
        .iter()
        .copied()
        .min_by_key(|card| (lengths[card.suit as usize], u8::MAX - strength(*card)))
}

/// The card that names the trump. In Shelem no trump exists until the declarer's first lead, so that
/// lead *is* the contract's suit: the top card of the side's longest and strongest suit. Hokm never
/// reaches this (its trump is called before a card is played).
pub(crate) fn name_trump(obs: &BotObservation<'_>, legal: &[Card]) -> Option<Card> {
    let lengths = suit_lengths(obs.hand);
    legal.iter().copied().max_by_key(|card| {
        (
            lengths[card.suit as usize],
            top_strength(obs.hand, card.suit),
            strength(*card),
        )
    })
}

/// Last resort so no policy has a panicking path: a seat on turn always holds a legal card
/// (AC-23), so this fallback is unreachable in play.
pub(crate) fn any_card(obs: &BotObservation<'_>, legal: &[Card]) -> Card {
    legal
        .first()
        .or_else(|| obs.hand.first())
        .copied()
        .unwrap_or(Card::new(Rank::Two, Suit::Clubs))
}
