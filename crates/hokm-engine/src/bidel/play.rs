//! Card play for Bidel (plan D4): one function that owns every rule about which card may be played.
//!
//! Follow suit is `core`'s; this module adds the three Bidel rules on top — the forced 2♣ opening lead
//! (AC-5), the first-trick ban on hearts and Q♠ (AC-7) and the ban on leading an unbroken heart
//! (AC-8) — so the state machine and the view cannot disagree about what is legal.

use crate::bidel::state::GameState;
use crate::bidel::state::Phase;
use crate::core::card::{Card, Rank, Suit};
use crate::core::seat::Seat;
use crate::core::trick::legal_cards;

/// 2 گشنیز, the card that opens every Bidel hand (AC-5).
pub const TWO_OF_CLUBS: Card = Card::new(Rank::Two, Suit::Clubs);

/// The cards `seat` may play, in hand order — empty when it is not that seat's turn (AC-6).
///
/// Every rule of play is here, so the board renders this list and never re-derives one (plan D4).
/// Only the seat on turn has cards: the wire names no seat, the actor is `current`.
pub fn legal(state: &GameState, seat: Seat) -> Vec<Card> {
    if state.phase != Phase::Playing || seat != state.current {
        return Vec::new();
    }
    let followed = legal_cards(&state.hands[seat as usize], state.trick.led_suit());

    if state.first_trick() {
        // Trick 1: the holder of 2♣ leads it and nothing else (AC-5).
        if state.trick.led_suit().is_none() {
            return followed
                .into_iter()
                .filter(|card| *card == TWO_OF_CLUBS)
                .collect();
        }
        // Then no heart and no Q♠ may be played to it, void or not (AC-7).
        let allowed: Vec<Card> = followed
            .iter()
            .copied()
            .filter(|card| !barred(*card))
            .collect();
        // The ban yields when it would leave nothing to play, exactly as follow suit does: thirteen
        // cards can be all hearts — one seat can be dealt the whole suit — and a hand with no legal
        // card is a hand nobody can move in. Only such a seat is ever offered a barred card.
        return if allowed.is_empty() {
            followed
        } else {
            allowed
        };
    }

    // A heart may not be led until one has gone off-suit (AC-8). A seat holding only hearts still has
    // to lead one, so the restriction yields there for the same reason as above.
    if state.trick.led_suit().is_none() && !state.hearts_broken {
        let allowed: Vec<Card> = followed
            .iter()
            .copied()
            .filter(|card| card.suit != Suit::Hearts)
            .collect();
        return if allowed.is_empty() {
            followed
        } else {
            allowed
        };
    }

    followed
}

/// The first trick's bar (AC-7): a heart, or the Queen of spades.
fn barred(card: Card) -> bool {
    card.suit == Suit::Hearts || card == Card::new(Rank::Queen, Suit::Spades)
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;
    use crate::api::Difficulty;
    use crate::bidel::Action;
    use crate::core::seat::SEATS;

    /// A state in play: the four passes are the only way in (AC-4), and 2♣ is on lead.
    fn in_play(seed: u64) -> GameState {
        let mut state = GameState::new_match(Some(seed), Difficulty::Normal);
        while state.phase == Phase::Passing {
            let cards: [Card; 3] = state.hands[state.current as usize][..3]
                .try_into()
                .expect("three cards while passing");
            state
                .act(state.seq, Action::PassCards { cards })
                .expect("a legal pass");
        }
        state
    }

    /// The same state one trick on. Playing the first trick out is also what clears the first-trick
    /// ban (AC-7), so a rule test below is not fighting it.
    fn after_first_trick(seed: u64) -> GameState {
        let mut state = in_play(seed);
        for _ in 0..SEATS {
            let card = legal(&state, state.current)[0];
            state
                .act(state.seq, Action::PlayCard { card })
                .expect("a legal card");
        }
        state
    }

    #[test]
    fn ac5_two_of_clubs_leads_the_first_trick_and_nothing_else_is_legal_there() {
        let state = in_play(7);
        let leader = state.current;
        assert!(
            state.hands[leader as usize].contains(&TWO_OF_CLUBS),
            "the seat on lead holds 2♣"
        );
        assert_eq!(
            legal(&state, leader),
            [TWO_OF_CLUBS],
            "2♣ is the only legal lead (AC-5)"
        );
        for seat in Seat::ALL.into_iter().filter(|seat| *seat != leader) {
            assert!(
                legal(&state, seat).is_empty(),
                "{seat} is not on turn, so it has nothing to play"
            );
        }
    }

    #[test]
    fn ac6_with_the_led_suit_in_hand_only_that_suit_is_offered() {
        let mut state = after_first_trick(7);
        let leader = state.current;
        let diamond = Card::new(Rank::Nine, Suit::Diamonds);
        state.hands[leader as usize] = vec![diamond, Card::new(Rank::Ace, Suit::Spades)];
        state
            .act(state.seq, Action::PlayCard { card: diamond })
            .expect("a diamond lead");

        let follower = state.current;
        let small_diamond = Card::new(Rank::Three, Suit::Diamonds);
        state.hands[follower as usize] = vec![small_diamond, Card::new(Rank::Two, Suit::Clubs)];
        assert_eq!(
            legal(&state, follower),
            [small_diamond],
            "holding the led suit, only it is offered (AC-6)"
        );

        // A seat void in the led suit may play anything (AC-6).
        let mut state = after_first_trick(7);
        let leader = state.current;
        state.hands[leader as usize] = vec![Card::new(Rank::Nine, Suit::Diamonds)];
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: Card::new(Rank::Nine, Suit::Diamonds),
                },
            )
            .expect("a diamond lead");
        let void = state.current;
        state.hands[void as usize] = vec![
            Card::new(Rank::Three, Suit::Hearts),
            Card::new(Rank::Two, Suit::Clubs),
        ];
        assert_eq!(
            legal(&state, void),
            state.hands[void as usize],
            "a void seat may play any card it holds"
        );
    }

    #[test]
    fn ac7_no_heart_and_no_queen_of_spades_on_the_first_trick_even_when_void() {
        let mut state = in_play(7);
        state
            .act(state.seq, Action::PlayCard { card: TWO_OF_CLUBS })
            .expect("2♣ leads");
        let follower = state.current;
        // Void in clubs, the led suit: follow suit offers the whole hand, so only the ban can take
        // the heart and the Queen of spades away.
        state.hands[follower as usize] = vec![
            Card::new(Rank::Three, Suit::Hearts),
            Card::new(Rank::Queen, Suit::Spades),
            Card::new(Rank::Four, Suit::Diamonds),
        ];
        assert_eq!(
            legal(&state, follower),
            [Card::new(Rank::Four, Suit::Diamonds)],
            "no heart and no Q♠ to the first trick (AC-7)"
        );
    }

    /// AC-7 cannot deal a dead hand: a seat holding nothing but barred cards still gets its cards
    /// back, which the rule above only allows because the alternative is a stalled match.
    #[test]
    fn a_first_trick_seat_with_nothing_but_barred_cards_still_has_a_legal_card() {
        let mut state = in_play(7);
        state
            .act(state.seq, Action::PlayCard { card: TWO_OF_CLUBS })
            .expect("2♣ leads");
        let follower = state.current;
        let all_hearts: Vec<Card> = Rank::ALL
            .iter()
            .map(|rank| Card::new(*rank, Suit::Hearts))
            .collect();
        state.hands[follower as usize] = all_hearts.clone();
        assert_eq!(
            legal(&state, follower),
            all_hearts,
            "one seat can be dealt all thirteen hearts, and then the ban has to yield"
        );
    }

    #[test]
    fn ac8_a_heart_cannot_be_led_until_broken_and_can_after() {
        let mut state = after_first_trick(7);
        let leader = state.current;
        let diamond = Card::new(Rank::Five, Suit::Diamonds);
        state.hands[leader as usize] = vec![diamond, Card::new(Rank::Three, Suit::Hearts)];
        assert!(!state.hearts_broken);
        assert_eq!(
            legal(&state, leader),
            [diamond],
            "an unbroken heart may not be led (AC-8)"
        );
        state
            .act(state.seq, Action::PlayCard { card: diamond })
            .expect("a diamond lead");

        // A seat void in the led suit throws a heart: that is what breaks hearts (AC-8).
        let thrower = state.current;
        let heart = Card::new(Rank::Two, Suit::Hearts);
        state.hands[thrower as usize] = vec![heart, Card::new(Rank::Seven, Suit::Clubs)];
        state
            .act(state.seq, Action::PlayCard { card: heart })
            .expect("a void seat may throw a heart");
        assert!(state.hearts_broken, "a heart off-suit breaks hearts");

        for _ in 0..2 {
            let card = legal(&state, state.current)[0];
            state
                .act(state.seq, Action::PlayCard { card })
                .expect("a legal card");
        }
        let leader = state.current;
        state.hands[leader as usize] = vec![Card::new(Rank::Three, Suit::Hearts)];
        assert_eq!(
            legal(&state, leader),
            state.hands[leader as usize],
            "once broken, a heart may be led"
        );
    }

    #[test]
    fn ac9_the_highest_card_of_the_led_suit_wins_even_with_a_higher_card_offsuit() {
        let mut state = after_first_trick(7);
        for card in [
            Card::new(Rank::Two, Suit::Diamonds),
            Card::new(Rank::Ace, Suit::Spades),
            Card::new(Rank::King, Suit::Diamonds),
            Card::new(Rank::Three, Suit::Diamonds),
        ] {
            // One card each, so no seat is asked to follow a suit it holds: the trick is exactly the
            // four comparisons the rule is about.
            state.hands[state.current as usize] = vec![card];
            state
                .act(state.seq, Action::PlayCard { card })
                .expect("a legal card");
        }
        let winner = state.current;
        let trick = state.tricks.last().expect("the trick is kept for scoring");
        assert_eq!(trick.plays.len(), SEATS);
        assert_eq!(
            trick.winner, winner,
            "the King of the led suit takes it; the Ace off-suit never can (AC-9)"
        );
        assert_ne!(
            trick.winner, trick.plays[1].0,
            "the off-suit Ace did not win"
        );
        assert!(
            state.trick.plays().is_empty(),
            "the table is cleared for the next trick"
        );
    }

    #[test]
    fn a_full_hand_from_one_seed_plays_fifty_two_cards_into_thirteen_tricks() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let mut played = BTreeSet::new();
        for _ in 0..SEATS + 13 * SEATS {
            if state.phase == Phase::HandComplete {
                break;
            }
            let turn = state
                .bot_turn(Difficulty::Normal)
                .expect("every seat has a legal action");
            let crate::games::AnyAction::Bidel(action) = turn.action else {
                panic!("a Bidel bot returns a Bidel action");
            };
            if let Action::PlayCard { card } = action {
                assert!(played.insert(card), "{card} was played twice");
            }
            state
                .act(state.seq(), action)
                .expect("the bot's own legal action is legal");
        }
        assert_eq!(state.phase, Phase::HandComplete);
        assert_eq!(state.tricks.len(), 13, "thirteen tricks");
        assert_eq!(
            state
                .tricks
                .iter()
                .map(|trick| trick.plays.len())
                .sum::<usize>(),
            52,
            "all 52 cards, each once"
        );
        assert!(state.hands.iter().all(Vec::is_empty), "no card is left");
        let row = state
            .last_hand
            .as_ref()
            .map(|hand| hand.bidel)
            .expect("the finished hand is scored (AC-10)");
        assert_eq!(
            row.penalty.iter().sum::<u16>(),
            26,
            "the hand puts all 26 penalties on the table"
        );
        assert_eq!(
            state.penalties, row.penalty,
            "the first hand is the match total so far (AC-12)"
        );
        assert_eq!(row.moon, None, "first-legal play does not shoot the moon");
    }
}
