//! Pasur bots at three levels (plan D6, AC-15), ported from the Chogan reference engine.
//!
//! The same seam as the trick games: a `Difficulty` picks a zero-sized `&'static dyn Policy`, a
//! policy sees only its own hand and the public table, and its RNG is derived from
//! `(seed, seq, seat)` rather than advanced, so polling `bot_turn` twice returns the same move.
//!
//! - Easy: half the time a random legal move, otherwise the capture heuristic without sur risk.
//! - Normal: the heuristic with sur risk.
//! - Hard: 24 determinizations of the unseen cards, the opponent's best reply and our next best
//!   capture averaged.

use crate::api::Difficulty;
use crate::core::card::{Card, Rank, Suit};
use crate::pasur::rules::{
    card_points, is_jack, is_king, is_num, is_queen, options, value, LegalMove,
};
use crate::pasur::SEATS;
use crate::rng::Rng;

mod easy;
mod hard;
mod normal;

pub use easy::Easy;
pub use hard::Hard;
pub use normal::Normal;

pub(crate) trait Policy {
    fn play(&self, obs: &Observation<'_>, legal: &[LegalMove], rng: &mut Rng) -> LegalMove;
}

/// The policy a difficulty is played by.
pub(crate) fn for_level(level: Difficulty) -> &'static dyn Policy {
    match level {
        Difficulty::Easy => &Easy,
        Difficulty::Normal => &Normal,
        Difficulty::Hard => &Hard,
    }
}

/// Everything a Pasur policy may see: its own hand and the public table.
///
/// The opponent's hand has no field here, only its count; the unseen pool is built from what is
/// visible, exactly as the Chogan reference does.
pub struct Observation<'a> {
    pub(crate) hand: &'a [Card],
    pub(crate) table: &'a [Card],
    pub(crate) caps: &'a [Vec<Card>; SEATS],
    pub(crate) deck_len: usize,
    pub(crate) opponent_hand_len: u8,
}

/// Uniform value in `[0, 1)`, so the bot's noise term stays inside the reference's range.
pub(crate) fn unit(rng: &mut Rng) -> f64 {
    (rng.next_u64() >> 11) as f64 / (1u64 << 53) as f64
}

/// The inverse of `rules::card_id`: ids run ace-low rank × 4 + suit in `Suit::ALL` order.
pub(crate) fn card_from_id(id: u8) -> Card {
    let rank = match id / 4 {
        0 => Rank::Ace,
        1 => Rank::Two,
        2 => Rank::Three,
        3 => Rank::Four,
        4 => Rank::Five,
        5 => Rank::Six,
        6 => Rank::Seven,
        7 => Rank::Eight,
        8 => Rank::Nine,
        9 => Rank::Ten,
        10 => Rank::Jack,
        11 => Rank::Queen,
        _ => Rank::King,
    };
    Card::new(rank, Suit::ALL[(id % 4) as usize])
}

/// The cards the acting seat cannot see: the opponent's hand and the deck.
pub(crate) fn unseen(obs: &Observation<'_>) -> Vec<Card> {
    let mut seen = std::collections::BTreeSet::new();
    seen.extend(obs.hand.iter().copied());
    seen.extend(obs.table.iter().copied());
    for pile in obs.caps.iter() {
        seen.extend(pile.iter().copied());
    }
    (0..52u8)
        .map(card_from_id)
        .filter(|card| !seen.contains(card))
        .collect()
}

/// The risk that the opponent can clear the table we leave behind, in `{0, 3}`.
pub(crate) fn sur_risk(obs: &Observation<'_>, table: &[Card]) -> f64 {
    if table.is_empty() || obs.deck_len == 0 {
        return 0.0;
    }
    let pool = unseen(obs);
    let need = if table.iter().all(|card| is_num(*card)) {
        let sum: u16 = table.iter().map(|card| u16::from(value(*card))).sum();
        if (1..=10).contains(&sum) {
            let needed = 11 - sum as u8;
            pool.iter()
                .filter(|card| is_num(**card) && value(**card) == needed)
                .count()
        } else {
            0
        }
    } else if table.len() == 1 && (is_queen(table[0]) || is_king(table[0])) {
        let face = table[0].rank;
        pool.iter().filter(|card| card.rank == face).count()
    } else {
        0
    };
    if need == 0 {
        0.0
    } else if obs.opponent_hand_len > 0 {
        3.0
    } else {
        0.0
    }
}

/// The heuristic value of taking `set` from `table` with `card`.
pub(crate) fn gain_of(table: &[Card], card: Card, set: &[Card], sur_on: bool) -> f64 {
    let got: Vec<Card> = std::iter::once(card).chain(set.iter().copied()).collect();
    let mut value = points_of(&got)
        + 0.55 * got.iter().filter(|c| c.suit == Suit::Clubs).count() as f64
        + 0.12 * got.len() as f64;
    if sur_on && set.len() == table.len() && !is_jack(card) {
        value += 5.0;
    }
    value
}

/// `pointsOf` from the reference: ace or jack 1, 2♣ 2, 10♦ 3.
fn points_of(cards: &[Card]) -> f64 {
    cards.iter().map(|card| f64::from(card_points(*card))).sum()
}

/// The reference's move valuation for easy and normal; `with_sur_risk` is normal's difference.
pub(crate) fn eval_move(obs: &Observation<'_>, m: &LegalMove, with_sur_risk: bool) -> f64 {
    let table = obs.table;
    if !m.take.is_empty() {
        let got: Vec<Card> = std::iter::once(m.card)
            .chain(m.take.iter().copied())
            .collect();
        let mut v = points_of(&got)
            + 0.55 * got.iter().filter(|c| c.suit == Suit::Clubs).count() as f64
            + 0.12 * got.len() as f64;
        let after: Vec<Card> = table
            .iter()
            .copied()
            .filter(|card| !m.take.contains(card))
            .collect();
        if after.is_empty() && !is_jack(m.card) && obs.deck_len > 0 {
            v += 5.0;
        }
        if with_sur_risk {
            v -= sur_risk(obs, &after);
        }
        if is_jack(m.card) && got.len() < 4 {
            v -= 1.2;
        }
        v
    } else {
        let mut put = table.to_vec();
        put.push(m.card);
        let mut v = -(points_of(std::slice::from_ref(&m.card)) * 0.9
            + if m.card.suit == Suit::Clubs { 0.4 } else { 0.0 });
        if is_jack(m.card) {
            v -= 1.5;
        }
        if with_sur_risk {
            v -= sur_risk(obs, &put);
        }
        if is_num(m.card) {
            v -= 0.02 * f64::from(value(m.card));
        }
        v
    }
}

/// The heuristic choice: every legal move scored plus noise, first strictly-best wins.
pub(crate) fn choose_by_eval(
    obs: &Observation<'_>,
    legal: &[LegalMove],
    with_sur_risk: bool,
    rng: &mut Rng,
) -> LegalMove {
    let mut best = None;
    let mut best_v = -1e9_f64;
    for m in legal {
        let v = eval_move(obs, m, with_sur_risk) + unit(rng) * 0.01;
        if v > best_v {
            best_v = v;
            best = Some(m);
        }
    }
    best.cloned().unwrap_or_else(|| any_move(obs, legal))
}

/// The best capture for `hand` on `table`, or `value: 0` with no card when none takes.
pub(crate) struct Gain {
    pub value: f64,
    pub card: Option<Card>,
    pub set: Vec<Card>,
}

impl Gain {
    fn none() -> Self {
        Self {
            value: 0.0,
            card: None,
            set: Vec::new(),
        }
    }
}

pub(crate) fn best_gain(table: &[Card], hand: &[Card], sur_on: bool) -> Gain {
    let mut best = Gain::none();
    for &card in hand {
        for set in options(table, card) {
            let g = gain_of(table, card, &set, sur_on);
            if g > best.value {
                best = Gain {
                    value: g,
                    card: Some(card),
                    set,
                };
            }
        }
    }
    best
}

/// The lowest-value card in a sampled hand: fewest points, then lowest reference rank.
pub(crate) fn lowest(hand: &[Card]) -> Option<Card> {
    hand.iter()
        .copied()
        .min_by_key(|card| (card_points(*card), value(*card) - 1))
}

/// Last resort so no level has a panicking path: the seat on turn always has a legal move.
pub(crate) fn any_move(obs: &Observation<'_>, legal: &[LegalMove]) -> LegalMove {
    legal.first().cloned().unwrap_or(LegalMove {
        card: obs
            .hand
            .first()
            .copied()
            .unwrap_or(Card::new(Rank::Two, Suit::Clubs)),
        take: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::card::Rank;

    fn obs<'a>(
        hand: &'a [Card],
        table: &'a [Card],
        caps: &'a [Vec<Card>; SEATS],
        deck_len: usize,
        opponent_hand_len: u8,
    ) -> Observation<'a> {
        Observation {
            hand,
            table,
            caps,
            deck_len,
            opponent_hand_len,
        }
    }

    fn card(rank: Rank, suit: Suit) -> Card {
        Card::new(rank, suit)
    }

    #[test]
    fn unseen_is_everything_not_in_hand_table_or_either_pile() {
        let hand = [card(Rank::Ace, Suit::Clubs)];
        let table = [card(Rank::Two, Suit::Diamonds)];
        let caps = [
            vec![card(Rank::Three, Suit::Hearts)],
            vec![card(Rank::Four, Suit::Spades)],
        ];
        let o = obs(&hand, &table, &caps, 0, 0);
        let pool = unseen(&o);
        assert_eq!(pool.len(), 52 - 4);
        for gone in [hand[0], table[0], caps[0][0], caps[1][0]] {
            assert!(!pool.contains(&gone));
        }
        assert_eq!(
            pool[0],
            card(Rank::Ace, Suit::Diamonds),
            "id order, lowest unseen"
        );
    }

    #[test]
    fn sur_risk_sees_a_numeric_clear_or_a_lone_court_card() {
        let caps = [Vec::new(), Vec::new()];
        let table = [
            card(Rank::Five, Suit::Clubs),
            card(Rank::Three, Suit::Diamonds),
        ];
        // Sum 8, so an unseen 3 would clear: there are four threes in the deck minus the table 3
        // and the hand; keep the hand off threes and the risk is on.
        let hand = [card(Rank::Ace, Suit::Spades)];
        let o = obs(&hand, &table, &caps, 20, 4);
        assert_eq!(sur_risk(&o, &table), 3.0);
        // No opponent cards left, or no deck left: nothing to fear.
        let o = obs(&hand, &table, &caps, 20, 0);
        assert_eq!(sur_risk(&o, &table), 0.0);
        let o = obs(&hand, &table, &caps, 0, 4);
        assert_eq!(sur_risk(&o, &table), 0.0);
        // A table sum outside 1..=10 cannot be cleared by one numeric card.
        let high = [
            card(Rank::Six, Suit::Clubs),
            card(Rank::Five, Suit::Diamonds),
        ];
        let o = obs(&hand, &high, &caps, 20, 4);
        assert_eq!(sur_risk(&o, &high), 0.0, "sum 11 leaves no single card");
        // A lone queen: risk when another queen is unseen.
        let q = [card(Rank::Queen, Suit::Clubs)];
        let o = obs(&hand, &q, &caps, 20, 4);
        assert_eq!(sur_risk(&o, &q), 3.0);
        // Remove every other queen into the piles and the risk is gone.
        let caps = [
            vec![
                card(Rank::Queen, Suit::Diamonds),
                card(Rank::Queen, Suit::Hearts),
            ],
            vec![card(Rank::Queen, Suit::Spades)],
        ];
        let o = obs(&hand, &q, &caps, 20, 4);
        assert_eq!(sur_risk(&o, &q), 0.0);
    }

    #[test]
    fn gains_value_aces_jacks_clubs_and_surs_but_not_a_jack_clear() {
        let table = [card(Rank::Five, Suit::Clubs)];
        let six = card(Rank::Six, Suit::Clubs);
        let set = [card(Rank::Five, Suit::Clubs)];
        // 0 points (5, 6), 2 clubs * 0.55, 2 cards * 0.12, sur 5.
        let with_sur = gain_of(&table, six, &set, true);
        assert!((with_sur - (0.0 + 1.1 + 0.24 + 5.0)).abs() < 1e-9);
        let without = gain_of(&table, six, &set, false);
        assert!((without - 1.34).abs() < 1e-9);
        // A jack clearing the same table earns no sur even when `sur_on`.
        let jack = card(Rank::Jack, Suit::Spades);
        let jack_gain = gain_of(&table, jack, &set, true);
        assert!((jack_gain - (1.0 + 0.55 + 0.24)).abs() < 1e-9);
        // ace 1 + jack 1 + 2♣ 2 + 10♦ 3 from the captured cards.
        let rich_table = [
            card(Rank::Ace, Suit::Hearts),
            card(Rank::Two, Suit::Clubs),
            card(Rank::Ten, Suit::Diamonds),
            card(Rank::Jack, Suit::Clubs),
        ];
        let seven = card(Rank::Seven, Suit::Spades);
        let gain = gain_of(&rich_table, seven, &rich_table, false);
        let expected = 7.0 + 0.55 * 2.0 + 0.12 * 5.0;
        assert!((gain - expected).abs() < 1e-9);
    }

    #[test]
    fn best_gain_prefers_the_richest_capture_and_returns_none_when_nothing_takes() {
        let table = [
            card(Rank::Five, Suit::Clubs),
            card(Rank::Three, Suit::Diamonds),
            card(Rank::Two, Suit::Hearts),
        ];
        let hand = [card(Rank::Six, Suit::Spades)];
        let best = best_gain(&table, &hand, false);
        // 5♣ is the only capture with a club; 3♦+2♥ has one more card (0.12) but no club (0.55).
        assert_eq!(best.card, Some(hand[0]));
        assert_eq!(best.set, vec![table[0]]);
        let no_take = best_gain(&table, &[card(Rank::Seven, Suit::Clubs)], false);
        assert_eq!(no_take.card, None);
        assert_eq!(no_take.value, 0.0);
    }

    #[test]
    fn lowest_sorts_by_points_then_reference_rank_ace_low() {
        let hand = [
            card(Rank::King, Suit::Hearts),
            card(Rank::Ace, Suit::Spades),
            card(Rank::Two, Suit::Diamonds),
        ];
        // Two♦ has 0 points and reference rank 1 (Two); King 0 points rank 12; Ace 1 point.
        assert_eq!(lowest(&hand), Some(card(Rank::Two, Suit::Diamonds)));
        let hand = [
            card(Rank::King, Suit::Hearts),
            card(Rank::Ace, Suit::Spades),
        ];
        assert_eq!(lowest(&hand), Some(card(Rank::King, Suit::Hearts)));
    }

    #[test]
    fn all_levels_answer_from_the_offered_legal_moves_and_are_deterministic() {
        let table = [
            card(Rank::Five, Suit::Clubs),
            card(Rank::Three, Suit::Diamonds),
            card(Rank::Two, Suit::Hearts),
        ];
        let hand = [
            card(Rank::Six, Suit::Spades),
            card(Rank::Seven, Suit::Clubs),
        ];
        let caps = [Vec::new(), Vec::new()];
        let o = obs(&hand, &table, &caps, 24, 4);
        let legal = crate::pasur::rules::moves(&table, &hand);
        for level in [Difficulty::Easy, Difficulty::Normal, Difficulty::Hard] {
            let policy = for_level(level);
            let mut a = Rng::derive(42, 7, crate::core::seat::Seat::South);
            let mut b = Rng::derive(42, 7, crate::core::seat::Seat::South);
            let first = policy.play(&o, &legal, &mut a);
            let again = policy.play(&o, &legal, &mut b);
            assert_eq!(first, again, "{level:?} is deterministic");
            assert!(
                legal.contains(&first),
                "{level:?} picked a move outside the legal offer: {first:?}"
            );
        }
    }

    #[test]
    fn easy_is_not_always_random_and_sees_multiple_streams() {
        let table = [card(Rank::Five, Suit::Clubs)];
        let hand = [
            card(Rank::Six, Suit::Spades),
            card(Rank::Seven, Suit::Clubs),
        ];
        let caps = [Vec::new(), Vec::new()];
        let o = obs(&hand, &table, &caps, 24, 4);
        let legal = crate::pasur::rules::moves(&table, &hand);
        let mut seen = std::collections::BTreeSet::new();
        for seq in 0..64u32 {
            let mut rng = Rng::derive(7, seq, crate::core::seat::Seat::South);
            let move_ = for_level(Difficulty::Easy).play(&o, &legal, &mut rng);
            seen.insert((move_.card, move_.take.is_empty()));
        }
        assert!(
            seen.len() >= 2,
            "easy uses both random and heuristic branches"
        );
    }
}
