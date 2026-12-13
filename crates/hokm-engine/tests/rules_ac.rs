//! Rule tests for the shared trick-taking core, named by acceptance criterion (plan D9):
//! AC-15 (legal card set), AC-16 (trick resolution), AC-17 (anticlockwise order),
//! AC-28 (deterministic shuffle).

use hokm_engine::core::card::{Card, Rank, Suit};
use hokm_engine::core::deck::{Deck, DECK_SIZE};
use hokm_engine::core::seat::{Seat, Team};
use hokm_engine::core::trick::{is_legal, legal_cards, Trick};
use hokm_engine::rng::Rng;

fn card(rank: Rank, suit: Suit) -> Card {
    Card::new(rank, suit)
}

/// Four seats starting at `leader`, in play order.
fn order_from(leader: Seat) -> Vec<Seat> {
    let mut order = Vec::new();
    let mut seat = leader;
    for _ in 0..Seat::ALL.len() {
        order.push(seat);
        seat = seat.next();
    }
    order
}

// --- AC-17: seats, teams, play order -------------------------------------------------------

#[test]
fn ac17_play_order_is_anticlockwise_from_any_leader() {
    // me (bottom) -> right opponent -> partner (top) -> left opponent, and back to me.
    assert_eq!(
        order_from(Seat::South),
        [Seat::South, Seat::East, Seat::North, Seat::West]
    );
    assert_eq!(
        order_from(Seat::West),
        [Seat::West, Seat::South, Seat::East, Seat::North]
    );
}

#[test]
fn ac17_partner_sits_opposite_and_teams_are_fixed() {
    for seat in Seat::ALL {
        assert_eq!(seat.partner(), seat.next().next());
        assert_eq!(seat.partner().team(), seat.team());
        assert_ne!(seat.next().team(), seat.team());
    }
    assert_eq!([Seat::South.team(), Seat::North.team()], [Team::A, Team::A]);
    assert_eq!([Seat::East.team(), Seat::West.team()], [Team::B, Team::B]);
    assert_eq!((Team::A.index(), Team::B.index()), (0, 1));
}

#[test]
fn ac17_a_trick_is_played_in_anticlockwise_order_and_its_winner_leads_next() {
    let leader = Seat::West;
    let trump = Some(Suit::Hearts);
    let mut trick = Trick::new();
    for (index, seat) in order_from(leader).into_iter().enumerate() {
        let suit = if index == 3 {
            Suit::Hearts
        } else {
            Suit::Spades
        };
        assert!(trick.play(seat, card(Rank::ALL[index], suit)));
    }
    assert_eq!(
        trick
            .plays()
            .iter()
            .map(|played| played.seat)
            .collect::<Vec<_>>(),
        order_from(leader)
    );
    assert_eq!(trick.led_by(), Some(leader));

    let winner = trick.winner(trump);
    assert_eq!(
        winner,
        Some(Seat::North),
        "the last seat ruffed with hearts"
    );

    let mut next_trick = Trick::new();
    let next_leader = winner.expect("a completed trick has a winner");
    assert!(next_trick.play(next_leader, card(Rank::Two, Suit::Clubs)));
    assert_eq!(next_trick.led_by(), Some(next_leader));
}

// --- AC-15: follow-suit legality -----------------------------------------------------------

#[test]
fn ac15_you_must_follow_the_led_suit_when_able() {
    let hand = [
        card(Rank::Ace, Suit::Clubs),
        card(Rank::Five, Suit::Hearts),
        card(Rank::King, Suit::Hearts),
    ];
    let legal = legal_cards(&hand, Some(Suit::Hearts));

    assert_eq!(
        legal,
        [
            card(Rank::Five, Suit::Hearts),
            card(Rank::King, Suit::Hearts)
        ]
    );
    for held in hand {
        assert_eq!(
            is_legal(&hand, Some(Suit::Hearts), held),
            legal.contains(&held)
        );
    }
    assert!(!is_legal(
        &hand,
        Some(Suit::Hearts),
        card(Rank::Ace, Suit::Clubs)
    ));
}

#[test]
fn ac15_a_void_player_may_discard_any_card() {
    let hand = [
        card(Rank::Two, Suit::Clubs),
        card(Rank::Ten, Suit::Diamonds),
        card(Rank::Ace, Suit::Spades),
    ];
    assert_eq!(legal_cards(&hand, Some(Suit::Hearts)), hand);
    assert!(hand
        .iter()
        .all(|&held| is_legal(&hand, Some(Suit::Hearts), held)));
}

#[test]
fn ac15_trump_never_restricts_the_legal_set() {
    // Holding trump does not free you from following the led suit.
    let hand = [card(Rank::Ace, Suit::Hearts), card(Rank::Two, Suit::Clubs)];
    assert_eq!(
        legal_cards(&hand, Some(Suit::Clubs)),
        [card(Rank::Two, Suit::Clubs)]
    );
}

#[test]
fn ac15_leading_a_trick_and_the_first_card_decide_the_led_suit() {
    let hand = [card(Rank::Two, Suit::Clubs), card(Rank::Ace, Suit::Spades)];
    assert_eq!(legal_cards(&hand, None), hand);

    let mut trick = Trick::new();
    assert_eq!(trick.led_suit(), None);
    assert!(trick.play(Seat::East, card(Rank::Ace, Suit::Diamonds)));
    assert_eq!(trick.led_suit(), Some(Suit::Diamonds));
    assert_eq!(trick.winner(None), Some(Seat::East));
}

// --- AC-16: trick resolution ---------------------------------------------------------------

#[test]
fn ac16_highest_trump_wins_with_trump_present() {
    let mut trick = Trick::new();
    trick.play(Seat::South, card(Rank::Ace, Suit::Spades));
    trick.play(Seat::East, card(Rank::Nine, Suit::Hearts));
    trick.play(Seat::North, card(Rank::King, Suit::Spades));
    trick.play(Seat::West, card(Rank::Two, Suit::Hearts));
    assert_eq!(trick.winner(Some(Suit::Hearts)), Some(Seat::East));
}

#[test]
fn ac16_with_no_trump_played_the_highest_card_of_the_led_suit_wins() {
    let mut trick = Trick::new();
    trick.play(Seat::South, card(Rank::Ten, Suit::Diamonds));
    trick.play(Seat::East, card(Rank::Ace, Suit::Clubs));
    trick.play(Seat::North, card(Rank::King, Suit::Diamonds));
    trick.play(Seat::West, card(Rank::Two, Suit::Diamonds));
    assert_eq!(trick.winner(Some(Suit::Spades)), Some(Seat::North));
    assert_eq!(trick.winner(None), Some(Seat::North));
}

#[test]
fn ac16_off_suit_non_trump_cards_cannot_win() {
    let mut trick = Trick::new();
    trick.play(Seat::South, card(Rank::Two, Suit::Spades));
    trick.play(Seat::East, card(Rank::Ace, Suit::Hearts));
    trick.play(Seat::North, card(Rank::Three, Suit::Spades));
    trick.play(Seat::West, card(Rank::King, Suit::Diamonds));
    assert_eq!(trick.winner(Some(Suit::Clubs)), Some(Seat::North));
    assert_eq!(trick.winner(None), Some(Seat::North));
}

#[test]
fn ac16_when_trump_is_led_the_highest_trump_wins() {
    let mut trick = Trick::new();
    trick.play(Seat::South, card(Rank::Jack, Suit::Hearts));
    trick.play(Seat::East, card(Rank::Ace, Suit::Hearts));
    trick.play(Seat::North, card(Rank::Ace, Suit::Spades));
    trick.play(Seat::West, card(Rank::King, Suit::Hearts));
    assert_eq!(trick.winner(Some(Suit::Hearts)), Some(Seat::East));
}

#[test]
fn ac16_a_void_player_ruffing_beats_a_higher_led_suit_card() {
    let mut trick = Trick::new();
    trick.play(Seat::South, card(Rank::Ace, Suit::Clubs));
    trick.play(Seat::East, card(Rank::King, Suit::Clubs));
    trick.play(Seat::North, card(Rank::Two, Suit::Diamonds));
    trick.play(Seat::West, card(Rank::Queen, Suit::Clubs));
    assert_eq!(trick.winner(Some(Suit::Diamonds)), Some(Seat::North));
}

// --- AC-28: deterministic seeded shuffle ---------------------------------------------------

#[test]
fn ac28_ten_thousand_seeded_shuffles_are_permutations_and_repeat_exactly() {
    let mut full = *Deck::full().cards();
    full.sort_unstable();
    let mut first_seen = std::collections::BTreeSet::new();

    for seed in 0..10_000u64 {
        let cards = *Deck::shuffled(&mut Rng::new(seed)).cards();
        assert_eq!(cards.len(), DECK_SIZE);

        let mut sorted = cards;
        sorted.sort_unstable();
        assert_eq!(sorted, full, "seed {seed} lost or duplicated a card");

        let again = *Deck::shuffled(&mut Rng::new(seed)).cards();
        assert_eq!(cards, again, "seed {seed} did not repeat");
        first_seen.insert(cards);
    }

    assert!(
        first_seen.len() > 9_000,
        "seeds must not collapse to a few deals, got {}",
        first_seen.len()
    );
}

#[test]
fn ac28_a_seed_plus_the_deal_is_reproducible_end_to_end() {
    // The same seed, replayed through a fresh RNG, hands out the same 52 cards in the same order.
    let mut a = Rng::new(20_261_213);
    let mut b = Rng::new(20_261_213);
    let deal_a = Deck::shuffled(&mut a).into_cards();
    let deal_b = Deck::shuffled(&mut b).into_cards();
    assert_eq!(deal_a, deal_b);

    let json_a = serde_json::to_string(&deal_a[..]).expect("deck serialises");
    let json_b = serde_json::to_string(&deal_b[..]).expect("deck serialises");
    assert_eq!(json_a, json_b, "byte-identical deal");
}
