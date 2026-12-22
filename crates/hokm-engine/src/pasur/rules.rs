//! Pasur's capture rules (Chogan reference): numeric subsets to eleven, jack takes everything but
//! queens and kings, queen takes a queen, king takes a king; a take is compulsory.

use serde::{Deserialize, Serialize};

use crate::core::card::{Card, Rank, Suit};

/// Why a table clear did not score a sur (Chogan #1453): a jack clear, or the deck being empty.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NoSur {
    Jack,
    Last,
}

/// One legal play for the seat on turn: a card and the table subset it must capture, if any.
/// An empty `take` is a card that stays on the table.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LegalMove {
    pub card: Card,
    pub take: Vec<Card>,
}

/// Card value in Pasur: ace 1, two..ten face value, jack 11, queen 12, king 13.
pub fn value(card: Card) -> u8 {
    match card.rank {
        Rank::Ace => 1,
        Rank::Two => 2,
        Rank::Three => 3,
        Rank::Four => 4,
        Rank::Five => 5,
        Rank::Six => 6,
        Rank::Seven => 7,
        Rank::Eight => 8,
        Rank::Nine => 9,
        Rank::Ten => 10,
        Rank::Jack => 11,
        Rank::Queen => 12,
        Rank::King => 13,
    }
}

/// Numeric cards are ace through ten.
pub fn is_num(card: Card) -> bool {
    value(card) <= 10
}

pub fn is_jack(card: Card) -> bool {
    card.rank == Rank::Jack
}

pub fn is_queen(card: Card) -> bool {
    card.rank == Rank::Queen
}

pub fn is_king(card: Card) -> bool {
    card.rank == Rank::King
}

/// The reference engine's stable card id: ace-low rank index × 4 + suit index (clubs, diamonds,
/// hearts, spades). Used only for deterministic ordering of subsets and the unseen pool.
pub fn card_id(card: Card) -> u8 {
    (value(card) - 1) * 4 + card.suit as u8
}

fn sort_by_id(cards: &mut [Card]) {
    cards.sort_by_key(|card| card_id(*card));
}

/// Every way `card` can capture from `table`; empty means it cannot capture and must be placed.
pub fn options(table: &[Card], card: Card) -> Vec<Vec<Card>> {
    let mut out = Vec::new();
    if is_num(card) {
        let target = 11u8.saturating_sub(value(card));
        let nums: Vec<Card> = table.iter().copied().filter(|held| is_num(*held)).collect();
        let mut pick = Vec::new();
        walk(&nums, target, 0, 0, &mut pick, &mut out);
    } else if is_jack(card) {
        let all: Vec<Card> = table
            .iter()
            .copied()
            .filter(|held| !is_queen(*held) && !is_king(*held))
            .collect();
        if !all.is_empty() {
            out.push(all);
        }
    } else {
        let queen = is_queen(card);
        for held in table {
            if (queen && is_queen(*held)) || (!queen && is_king(*held)) {
                out.push(vec![*held]);
            }
        }
    }
    for option in &mut out {
        sort_by_id(option);
    }
    out
}

fn walk(
    nums: &[Card],
    target: u8,
    start: usize,
    sum: u8,
    pick: &mut Vec<Card>,
    out: &mut Vec<Vec<Card>>,
) {
    if sum == target && !pick.is_empty() {
        out.push(pick.clone());
    }
    if sum >= target {
        return;
    }
    for index in start..nums.len() {
        pick.push(nums[index]);
        walk(
            nums,
            target,
            index + 1,
            sum.saturating_add(value(nums[index])),
            pick,
            out,
        );
        pick.pop();
    }
}

/// True when two captured subsets hold the same cards, in any order.
pub fn same_set(a: &[Card], b: &[Card]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut x = a.to_vec();
    let mut y = b.to_vec();
    sort_by_id(&mut x);
    sort_by_id(&mut y);
    x == y
}

/// Resolves the capture an action asks for: `Some(canonical take)` when legal, `None` otherwise.
///
/// With no capture available an empty `take` is the only legal request. With one capture available
/// an empty `take` auto-picks it; with several, the request must name one of them.
pub fn resolve(table: &[Card], card: Card, take: &[Card]) -> Option<Vec<Card>> {
    let choices = options(table, card);
    if choices.is_empty() {
        return take.is_empty().then(Vec::new);
    }
    if take.is_empty() {
        return (choices.len() == 1).then(|| choices[0].clone());
    }
    choices.into_iter().find(|option| same_set(option, take))
}

/// Every legal play for `hand` on `table`: each card once for a placement, once per capture subset.
pub fn moves(table: &[Card], hand: &[Card]) -> Vec<LegalMove> {
    let mut out = Vec::new();
    for &card in hand {
        let choices = options(table, card);
        if choices.is_empty() {
            out.push(LegalMove {
                card,
                take: Vec::new(),
            });
        } else {
            for take in choices {
                out.push(LegalMove { card, take });
            }
        }
    }
    out
}

/// What a table-clearing capture earns after the card leaves the hand.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Clear {
    Sur,
    NoSur(NoSur),
}

/// A clear scores a sur only for a non-jack card while the deck is not empty.
pub fn clear(card: Card, deck_nonempty: bool) -> Clear {
    if !is_jack(card) && deck_nonempty {
        Clear::Sur
    } else if is_jack(card) {
        Clear::NoSur(NoSur::Jack)
    } else {
        Clear::NoSur(NoSur::Last)
    }
}

/// Whether `card` can ever be captured by a card of the same suit/value helper below.
pub fn is_two_of_clubs(card: Card) -> bool {
    card.rank == Rank::Two && card.suit == Suit::Clubs
}

pub fn is_ten_of_diamonds(card: Card) -> bool {
    card.rank == Rank::Ten && card.suit == Suit::Diamonds
}

/// A card's immediate point value when captured: ace or jack 1, 2♣ 2, 10♦ 3.
pub fn card_points(card: Card) -> u8 {
    let mut points = 0;
    if card.rank == Rank::Ace || is_jack(card) {
        points += 1;
    }
    if is_two_of_clubs(card) {
        points += 2;
    }
    if is_ten_of_diamonds(card) {
        points += 3;
    }
    points
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(rank: Rank, suit: Suit) -> Card {
        Card::new(rank, suit)
    }

    #[test]
    fn numeric_cards_may_take_more_than_one_subset_summing_to_eleven() {
        let table = [
            card(Rank::Five, Suit::Clubs),
            card(Rank::Three, Suit::Diamonds),
            card(Rank::Two, Suit::Hearts),
            card(Rank::Six, Suit::Spades),
        ];
        let takes = options(&table, card(Rank::Six, Suit::Clubs));
        assert_eq!(
            takes,
            vec![
                vec![card(Rank::Five, Suit::Clubs)],
                vec![
                    card(Rank::Two, Suit::Hearts),
                    card(Rank::Three, Suit::Diamonds)
                ],
            ],
            "5 and 3+2 both make 11 with a 6"
        );
        // Each take is sorted by card id: 2♥ (1*4+2=6) before 3♦ (2*4+1=9).
        let mut sorted = takes[1].clone();
        sort_by_id(&mut sorted);
        assert_eq!(takes[1], sorted);
    }

    #[test]
    fn ace_is_one_and_ten_needs_only_an_ace() {
        let table = [
            card(Rank::Ace, Suit::Hearts),
            card(Rank::Nine, Suit::Spades),
            card(Rank::Two, Suit::Clubs),
        ];
        assert_eq!(
            options(&table, card(Rank::Ten, Suit::Diamonds)),
            vec![vec![card(Rank::Ace, Suit::Hearts)]]
        );
        let ace_table = [
            card(Rank::Ten, Suit::Spades),
            card(Rank::Ace, Suit::Hearts),
            card(Rank::Two, Suit::Clubs),
        ];
        assert_eq!(
            options(&ace_table, card(Rank::Ace, Suit::Clubs)),
            vec![vec![card(Rank::Ten, Suit::Spades)]],
            "an ace needs 10, not itself"
        );
    }

    #[test]
    fn jack_takes_everything_but_queens_and_kings() {
        let q = card(Rank::Queen, Suit::Clubs);
        let k = card(Rank::King, Suit::Hearts);
        let five = card(Rank::Five, Suit::Diamonds);
        let jack = card(Rank::Jack, Suit::Spades);
        let table = [q, five, k, jack];
        assert_eq!(
            options(&table, card(Rank::Jack, Suit::Hearts)),
            vec![vec![
                card(Rank::Five, Suit::Diamonds),
                card(Rank::Jack, Suit::Spades)
            ]]
        );
        // Only queens and kings: the jack cannot take and stays on the table.
        assert!(options(&[q, k], card(Rank::Jack, Suit::Hearts)).is_empty());
    }

    #[test]
    fn queen_takes_a_queen_and_king_takes_a_king_with_one_option_each() {
        let qc = card(Rank::Queen, Suit::Clubs);
        let qh = card(Rank::Queen, Suit::Hearts);
        let kh = card(Rank::King, Suit::Hearts);
        assert_eq!(
            options(&[qc, kh, qh], card(Rank::Queen, Suit::Diamonds)),
            vec![
                vec![kh].into_iter().filter(|_| false).chain([qc]).collect(),
                vec![qh]
            ]
        );
        assert_eq!(
            options(&[qc, qh], card(Rank::King, Suit::Spades)),
            Vec::<Vec<Card>>::new()
        );
        assert_eq!(
            options(&[qc, kh], card(Rank::King, Suit::Spades)),
            vec![vec![kh]]
        );
    }

    #[test]
    fn resolve_requires_a_take_when_one_is_available_and_allows_only_real_options() {
        let table = [
            card(Rank::Five, Suit::Clubs),
            card(Rank::Three, Suit::Diamonds),
            card(Rank::Two, Suit::Hearts),
            card(Rank::Nine, Suit::Spades),
        ];
        let six = card(Rank::Six, Suit::Clubs);
        assert_eq!(resolve(&table, six, &[]), None, "two options need a choice");
        assert_eq!(
            resolve(&table, six, &[card(Rank::Five, Suit::Clubs)]),
            Some(vec![card(Rank::Five, Suit::Clubs)])
        );
        assert_eq!(
            resolve(
                &table,
                six,
                &[
                    card(Rank::Two, Suit::Hearts),
                    card(Rank::Three, Suit::Diamonds)
                ]
            ),
            Some(vec![
                card(Rank::Two, Suit::Hearts),
                card(Rank::Three, Suit::Diamonds)
            ]),
            "the requested subset matches regardless of order"
        );
        assert_eq!(
            resolve(&table, six, &[card(Rank::Nine, Suit::Spades)]),
            None
        );
        // One option may be auto-picked with an empty request, and a non-take card takes empty.
        let one = [card(Rank::Five, Suit::Clubs)];
        assert_eq!(
            resolve(&one, six, &[]),
            Some(vec![card(Rank::Five, Suit::Clubs)])
        );
        let seven = card(Rank::Seven, Suit::Clubs);
        assert_eq!(resolve(&one, seven, &[]), Some(Vec::new()));
        assert_eq!(resolve(&one, seven, &[card(Rank::Five, Suit::Clubs)]), None);
        // No capture available: a nonempty take is refused.
        assert_eq!(
            resolve(
                &[card(Rank::Two, Suit::Clubs)],
                seven,
                &[card(Rank::Two, Suit::Clubs)]
            ),
            None
        );
    }

    #[test]
    fn moves_list_every_card_with_every_capture_subset() {
        let table = [
            card(Rank::Five, Suit::Clubs),
            card(Rank::Three, Suit::Diamonds),
            card(Rank::Two, Suit::Hearts),
        ];
        let hand = [
            card(Rank::Six, Suit::Clubs),
            card(Rank::Seven, Suit::Hearts),
        ];
        let moves = moves(&table, &hand);
        assert_eq!(
            moves.len(),
            3,
            "two subsets for the six, one placement for the seven"
        );
        assert_eq!(moves[0].card, hand[0]);
        assert_eq!(moves[1].card, hand[0]);
        assert_eq!(
            moves[2],
            LegalMove {
                card: hand[1],
                take: Vec::new()
            }
        );
    }

    #[test]
    fn clear_explains_sur_jack_and_last_wave() {
        let six = card(Rank::Six, Suit::Clubs);
        let jack = card(Rank::Jack, Suit::Clubs);
        assert_eq!(clear(six, true), Clear::Sur);
        assert_eq!(clear(six, false), Clear::NoSur(NoSur::Last));
        assert_eq!(clear(jack, true), Clear::NoSur(NoSur::Jack));
        assert_eq!(clear(jack, false), Clear::NoSur(NoSur::Jack));
    }

    #[test]
    fn point_values_match_the_reference() {
        assert_eq!(card_points(card(Rank::Ace, Suit::Spades)), 1);
        assert_eq!(card_points(card(Rank::Jack, Suit::Diamonds)), 1);
        assert_eq!(card_points(card(Rank::Two, Suit::Clubs)), 2);
        assert_eq!(card_points(card(Rank::Ten, Suit::Diamonds)), 3);
        assert_eq!(card_points(card(Rank::King, Suit::Hearts)), 0);
        assert_eq!(card_points(card(Rank::Ace, Suit::Clubs)), 1);
    }
}
