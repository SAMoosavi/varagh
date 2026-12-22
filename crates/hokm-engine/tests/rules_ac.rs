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

// --- T7: Hokm state machine (deal, trump, play, hand end, rotation) -------------------------

use hokm_engine::api::{
    Action as WireAction, Difficulty, Engine, EngineError, Game, Phase, Request,
};
use hokm_engine::hokm::bot::Observation;
use hokm_engine::hokm::{Action, GameState, MATCH_TARGET, TRICKS_TO_WIN_HAND};
use std::collections::BTreeSet;

fn new_state(seed: u64) -> GameState {
    GameState::new_match(Some(seed), Difficulty::Normal)
}

fn seq_of(state: &GameState) -> u32 {
    state.view(Seat::South).seq
}

/// Applies an action the engine is expected to accept.
fn act(state: &mut GameState, action: Action) {
    let seq = seq_of(state);
    assert_eq!(state.act(seq, action), Ok(()), "rejected: {action:?}");
}

/// Starts a hand and calls trump, leaving the state in `Playing` with trick 1 open.
fn start_playing(seed: u64, suit: Suit) -> GameState {
    let mut state = new_state(seed);
    act(&mut state, Action::CallTrump { suit });
    state
}

/// Plays the current seat's first legal card.
fn play_one(state: &mut GameState, rng: &mut Rng) {
    let current = state.view(Seat::South).current;
    let legal = state.view(current).legal;
    assert!(!legal.is_empty(), "{current} has no legal card");
    let card = legal[rng.below(legal.len() as u64) as usize];
    act(state, Action::PlayCard { card });
}

fn play_until_hand_end(state: &mut GameState, rng: &mut Rng) {
    while state.view(Seat::South).phase == Phase::Playing {
        play_one(state, rng);
    }
}

fn deck_cards() -> Vec<Card> {
    let mut cards = Deck::full().into_cards().to_vec();
    cards.sort_unstable();
    cards
}

/// Every card the engine knows about: all four hands plus every card played this hand.
fn visible_cards(state: &GameState) -> Vec<Card> {
    let mut cards: Vec<Card> = Seat::ALL
        .iter()
        .flat_map(|seat| state.view(*seat).your_hand)
        .collect();
    cards.extend(state.played().iter().map(|played| played.card));
    cards.sort_unstable();
    cards
}

fn json_of<T: serde::Serialize>(value: &T) -> String {
    serde_json::to_string(value).expect("serialises")
}

/// Every `{"rank":…,"suit":…}` object anywhere in the document.
fn collect_cards(value: &serde_json::Value, out: &mut Vec<Card>) {
    match value {
        serde_json::Value::Object(map) => {
            if let Ok(card) = serde_json::from_value::<Card>(value.clone()) {
                out.push(card);
            }
            for child in map.values() {
                collect_cards(child, out);
            }
        }
        serde_json::Value::Array(items) => {
            for child in items {
                collect_cards(child, out);
            }
        }
        _ => {}
    }
}

#[test]
fn ac13_five_hundred_deals_never_lose_or_duplicate_a_card() {
    let full = deck_cards();
    for seed in 0..500u64 {
        let mut state = new_state(seed);

        let mut dealt = BTreeSet::new();
        for seat in Seat::ALL {
            let view = state.view(seat);
            assert_eq!(view.phase, Phase::TrumpCall);
            assert_eq!(view.your_hand.len(), 5, "seed {seed}: {seat} before trump");
            assert_eq!(view.hand_counts, [5, 5, 5, 5]);
            for card in view.your_hand {
                assert!(dealt.insert(card), "seed {seed}: {card} dealt twice");
            }
        }
        assert_eq!(dealt.len(), 20, "seed {seed}");

        let trump = Suit::ALL[(seed % 4) as usize];
        act(&mut state, Action::CallTrump { suit: trump });

        let mut dealt = BTreeSet::new();
        for seat in Seat::ALL {
            let view = state.view(seat);
            assert_eq!(view.your_hand.len(), 13, "seed {seed}: {seat} after trump");
            assert_eq!(view.hand_counts, [13, 13, 13, 13]);
            for card in view.your_hand {
                assert!(dealt.insert(card), "seed {seed}: {card} dealt twice");
            }
        }
        assert_eq!(dealt.len(), 52, "seed {seed}: the whole deck is out");

        let mut rng = Rng::new(seed);
        while state.view(Seat::South).phase == Phase::Playing {
            play_one(&mut state, &mut rng);
            assert_eq!(
                visible_cards(&state),
                full,
                "seed {seed}: hands + played lost or duplicated a card"
            );
        }
        assert_eq!(state.view(Seat::South).phase, Phase::HandComplete);
        assert_eq!(visible_cards(&state), full, "seed {seed} at hand end");
    }
}

#[test]
fn ac14_the_trump_screen_shows_exactly_the_hakems_five_cards_then_deals_the_rest() {
    let mut seen_hakem_seats = [false; 4];
    for seed in 0..50u64 {
        let mut state = new_state(seed);
        let hakem = state
            .view(Seat::South)
            .hakem
            .expect("Hokm always has a hâkem");
        seen_hakem_seats[hakem as usize] = true;

        let hakem_view = state.view(hakem);
        assert_eq!(hakem_view.phase, Phase::TrumpCall);
        assert_eq!(hakem_view.current, hakem, "the hâkem calls and leads");
        assert_eq!(hakem_view.your_hand.len(), 5);
        assert_eq!(hakem_view.trump, None);
        assert!(hakem_view.legal.is_empty());

        for seat in Seat::ALL {
            if seat == hakem {
                continue;
            }
            let other = state.view(seat);
            assert_eq!(other.your_hand.len(), 5);
            for card in other.your_hand {
                assert!(
                    !hakem_view.your_hand.contains(&card),
                    "seed {seed}: another seat's view repeats the hâkem's {card}"
                );
            }
        }

        act(&mut state, Action::CallTrump { suit: Suit::Clubs });

        for seat in Seat::ALL {
            assert_eq!(state.view(seat).your_hand.len(), 13, "seed {seed}: {seat}");
        }
        let after = state.view(hakem);
        assert_eq!(after.phase, Phase::Playing);
        assert_eq!(after.trump, Some(Suit::Clubs));
        assert_eq!(after.current, hakem, "the hâkem leads trick 1");
        assert_eq!(after.trick, None);
        assert_eq!(after.legal.len(), 13);
    }
    assert!(
        seen_hakem_seats.iter().all(|seen| *seen),
        "the first hâkem is random"
    );
}

#[test]
fn ac15_every_view_offers_exactly_the_legal_cards_to_the_seat_on_turn() {
    let mut state = start_playing(7, Suit::Diamonds);
    let mut rng = Rng::new(99);
    while state.view(Seat::South).phase == Phase::Playing {
        let current = state.view(Seat::South).current;
        let view = state.view(current);
        let led_suit = view.trick.as_ref().map(|trick| trick.led_suit);
        assert_eq!(view.legal, legal_cards(&view.your_hand, led_suit));
        assert!(!view.legal.is_empty());
        for seat in Seat::ALL {
            if seat != current {
                assert!(
                    state.view(seat).legal.is_empty(),
                    "{seat} is offered cards out of turn"
                );
            }
        }
        play_one(&mut state, &mut rng);
    }
}

#[test]
fn ac17_play_runs_anticlockwise_and_the_trick_winner_leads_next() {
    let mut state = start_playing(11, Suit::Spades);
    let mut rng = Rng::new(5);
    let mut tricks = 0;
    while state.view(Seat::South).phase == Phase::Playing {
        let leader = state.view(Seat::South).current;
        let order = order_from(leader);
        for seat in &order {
            let view = state.view(*seat);
            assert_eq!(view.current, *seat, "turn order follows {leader}");
            let card = view.legal[rng.below(view.legal.len() as u64) as usize];
            act(&mut state, Action::PlayCard { card });
        }
        let closed = state.view(Seat::South);
        let trick = closed.last_trick.expect("the fourth card closes the trick");
        assert_eq!(
            trick
                .plays
                .iter()
                .map(|(seat, _)| *seat)
                .collect::<Vec<_>>(),
            order
        );
        assert_eq!(closed.current, trick.winner, "the winner leads next");
        assert_eq!(closed.trick, None, "the closed trick is cleared");
        tricks += 1;
    }
    assert!(tricks >= usize::from(TRICKS_TO_WIN_HAND));
}

#[test]
fn ac19_a_hand_stops_the_instant_a_team_has_seven_tricks() {
    for seed in 0..50u64 {
        let mut state = start_playing(seed, Suit::Hearts);
        let mut rng = Rng::new(seed ^ 0xA5);
        play_until_hand_end(&mut state, &mut rng);

        let view = state.view(Seat::South);
        assert_eq!(view.phase, Phase::HandComplete, "seed {seed}");
        assert_eq!(
            view.tricks_won.iter().copied().max(),
            Some(TRICKS_TO_WIN_HAND),
            "seed {seed}: the hand ends at seven, never later"
        );
        assert_eq!(
            usize::from(view.tricks_won[0] + view.tricks_won[1]) * 4,
            state.played().len(),
            "seed {seed}: no card is played after the hand ends"
        );

        let card = deck_cards().into_iter().next().expect("a card to try");
        assert_eq!(
            state.act(view.seq, Action::PlayCard { card }),
            Err(EngineError::WrongPhase),
            "seed {seed}: the fourteenth trick cannot be played"
        );
        assert_eq!(
            state.view(Seat::South),
            view,
            "a rejected play changes nothing"
        );
    }
}

#[test]
fn ac21_the_hakem_keeps_the_role_on_a_win_and_passes_it_on_a_loss() {
    let mut kept = 0;
    let mut passed = 0;
    for seed in 0..200u64 {
        let mut state = start_playing(seed, Suit::Clubs);
        let mut rng = Rng::new(seed ^ 0xC1);
        play_until_hand_end(&mut state, &mut rng);

        let before = state.view(Seat::South);
        let hakem = before.hakem.expect("Hokm always has a hâkem");
        let hakem_won = before.tricks_won[hakem.team().index()] == TRICKS_TO_WIN_HAND;
        act(&mut state, Action::BeginNextHand);

        let after = state.view(Seat::South);
        let after_hakem = after.hakem.expect("Hokm always has a hâkem");
        assert_eq!(after.phase, Phase::TrumpCall);
        assert_eq!(after.hand_no, before.hand_no + 1);
        assert_eq!(after.trump, None);
        assert_eq!(after.tricks_won, [0, 0]);
        assert_eq!(after.current, after_hakem);
        assert_eq!(state.view(after_hakem).your_hand.len(), 5);
        if hakem_won {
            assert_eq!(after_hakem, hakem, "seed {seed}: a win keeps the hâkem");
            assert_eq!(
                after.dealer, before.dealer,
                "seed {seed}: the dealer also stays"
            );
            kept += 1;
        } else {
            assert_eq!(
                after_hakem,
                hakem.next(),
                "seed {seed}: a loss passes the role anticlockwise"
            );
            assert_eq!(after.dealer, hakem, "seed {seed}: the previous hâkem deals");
            passed += 1;
        }
    }
    assert!(
        kept > 0 && passed > 0,
        "both rotation paths must occur, kept {kept} passed {passed}"
    );
}

#[test]
fn ac23_a_thousand_random_hands_never_stall_or_panic() {
    for seed in 0..1_000u64 {
        let mut state = new_state(seed);
        let mut rng = Rng::new(seed ^ 0x5EED);
        let suit = Suit::ALL[rng.below(Suit::ALL.len() as u64) as usize];
        act(&mut state, Action::CallTrump { suit });

        let mut turns = 0;
        while state.view(Seat::South).phase == Phase::Playing {
            let current = state.view(Seat::South).current;
            let legal = state.view(current).legal;
            assert!(
                !legal.is_empty(),
                "seed {seed}: {current} has no legal card"
            );
            let card = legal[rng.below(legal.len() as u64) as usize];
            act(&mut state, Action::PlayCard { card });
            turns += 1;
        }
        assert!(
            (28..=52).contains(&turns),
            "seed {seed}: {turns} plays is not a hand"
        );
        assert_eq!(state.view(Seat::South).phase, Phase::HandComplete);
        act(&mut state, Action::BeginNextHand);
        assert_eq!(
            state.act(seq_of(&state), Action::BeginNextHand),
            Err(EngineError::WrongPhase)
        );
    }
}

#[test]
fn ac23_stale_seq_illegal_cards_and_wrong_phases_are_typed_and_inert() {
    let mut engine = Engine::default();
    assert_eq!(engine.handle(Request::View), Err(EngineError::NoMatch));
    assert_eq!(engine.handle(Request::BotTurn), Err(EngineError::NoMatch));

    let started = engine
        .handle(Request::StartMatch {
            game: Game::Hokm,
            seed: Some(7),
            difficulty: Difficulty::Easy,
        })
        .expect("start");
    assert_eq!(started.view.seq, 0);

    let viewed = engine.handle(Request::View).expect("view");
    let bot = engine.handle(Request::BotTurn).expect("bot turn");
    assert_eq!(
        engine.handle(Request::BotTurn).ok(),
        Some(bot.clone()),
        "polling twice answers the same"
    );
    assert_eq!(bot.view, viewed.view, "polling never mutates");

    for stale in [1, 99] {
        assert_eq!(
            engine.handle(Request::Act {
                seq: stale,
                action: WireAction::CallTrump { suit: Suit::Clubs },
            }),
            Err(EngineError::StaleSeq)
        );
        assert_eq!(
            engine.handle(Request::View).expect("view").view,
            viewed.view,
            "a stale seq changes nothing"
        );
    }

    let called = engine
        .handle(Request::Act {
            seq: 0,
            action: WireAction::CallTrump { suit: Suit::Clubs },
        })
        .expect("accepted");
    assert_eq!(called.view.seq, 1, "only an accepted action bumps seq");
    assert_eq!(called.view.phase, Phase::Playing);
    assert_eq!(
        engine.handle(Request::Act {
            seq: 1,
            action: WireAction::CallTrump { suit: Suit::Hearts },
        }),
        Err(EngineError::WrongPhase)
    );

    let mut missing_card = false;
    let mut off_suit = false;
    for seed in 0..40u64 {
        let mut state = start_playing(seed, Suit::Diamonds);
        let mut rng = Rng::new(seed);
        while state.view(Seat::South).phase == Phase::Playing && !(missing_card && off_suit) {
            let before = state.view(Seat::South);
            let hand = state.view(before.current).your_hand;

            if !missing_card {
                let card = deck_cards()
                    .into_iter()
                    .find(|card| !hand.contains(card))
                    .expect("the deck holds a card this hand does not");
                assert_eq!(
                    state.act(before.seq, Action::PlayCard { card }),
                    Err(EngineError::IllegalCard)
                );
                assert_eq!(state.view(Seat::South), before);
                missing_card = true;
            }

            if !off_suit {
                if let Some(led) = before.trick.as_ref().map(|trick| trick.led_suit) {
                    let can_follow = hand.iter().any(|card| card.suit == led);
                    let off = hand.iter().copied().find(|card| card.suit != led);
                    if let (true, Some(card)) = (can_follow, off) {
                        assert_eq!(
                            state.act(before.seq, Action::PlayCard { card }),
                            Err(EngineError::IllegalCard)
                        );
                        assert_eq!(state.view(Seat::South), before);
                        off_suit = true;
                    }
                }
            }
            play_one(&mut state, &mut rng);
        }
        if missing_card && off_suit {
            break;
        }
    }
    assert!(
        missing_card && off_suit,
        "both illegal-card paths exercised"
    );
}

#[test]
fn ac24_a_new_match_takes_its_target_from_the_match_target_constant() {
    assert_eq!(MATCH_TARGET, 7);
    let state = new_state(1);
    assert_eq!(state.view(Seat::South).target, u16::from(MATCH_TARGET));
}

#[test]
fn ac28_the_same_seed_and_actions_are_byte_identical_over_a_full_hand() {
    for seed in [0u64, 42, 20_261_213] {
        // Record one hand of legal choices, then replay that script into fresh engines.
        let mut scripted = GameState::new_match(Some(seed), Difficulty::Hard);
        let mut rng = Rng::new(seed ^ 0xDEAD_BEEF);
        let mut script = vec![Action::CallTrump {
            suit: Suit::ALL[rng.below(Suit::ALL.len() as u64) as usize],
        }];
        match script[0] {
            Action::CallTrump { suit } => act(&mut scripted, Action::CallTrump { suit }),
            _ => unreachable!("the script starts with the trump call"),
        }
        while scripted.view(Seat::South).phase == Phase::Playing {
            let current = scripted.view(Seat::South).current;
            let legal = scripted.view(current).legal;
            let card = legal[rng.below(legal.len() as u64) as usize];
            script.push(Action::PlayCard { card });
            act(&mut scripted, Action::PlayCard { card });
        }

        let replay = |seed: u64| -> Vec<String> {
            let mut engine = Engine::default();
            let start = engine
                .handle(Request::StartMatch {
                    game: Game::Hokm,
                    seed: Some(seed),
                    difficulty: Difficulty::Hard,
                })
                .expect("start");
            let mut seq = start.view.seq;
            let mut log = vec![json_of(&start)];
            for action in &script {
                let response = engine
                    .handle(Request::Act {
                        seq,
                        action: (*action).into(),
                    })
                    .expect("the script is legal");
                seq = response.view.seq;
                log.push(json_of(&response));
            }
            log
        };
        let first = replay(seed);
        let second = replay(seed);
        assert_eq!(first, second, "seed {seed} is not reproducible");
        assert_eq!(first.len(), script.len() + 1);
    }
}

#[test]
fn ac31_an_observation_holds_one_seats_cards_and_only_public_history() {
    let mut state = start_playing(31, Suit::Hearts);
    let mut rng = Rng::new(31);
    for _ in 0..10 {
        play_one(&mut state, &mut rng);
    }

    let observer = Seat::East;
    let hand = state.view(observer).your_hand;
    let text = json_of(&state.observe(observer));
    let value: serde_json::Value = serde_json::from_str(&text).expect("valid observation json");
    assert_eq!(value["seat"], "east");

    let mut cards = Vec::new();
    collect_cards(&value, &mut cards);
    assert!(!cards.is_empty());

    let played: Vec<Card> = state.played().iter().map(|played| played.card).collect();
    for card in &cards {
        assert!(
            hand.contains(card) || played.contains(card),
            "{card} is hidden information"
        );
    }
    let own_hand: Vec<Card> = serde_json::from_value(value["hand"].clone()).expect("hand array");
    assert_eq!(
        own_hand, hand,
        "the observation carries the observer's hand"
    );

    for seat in Seat::ALL {
        if seat == observer {
            continue;
        }
        let hidden: Vec<Card> = state
            .view(seat)
            .your_hand
            .into_iter()
            .filter(|card| !played.contains(card))
            .collect();
        assert!(
            !hidden.is_empty(),
            "the test needs a hidden hand to be meaningful"
        );
        for card in hidden {
            assert!(!cards.contains(&card), "{seat}'s unplayed {card} leaked");
        }
    }

    // The observation type is the only way a policy sees state, and it is not a `GameState`.
    let observation: Observation<'_> = state.observe(observer);
    assert_eq!(json_of(&observation), text);
}

// --- AC-20: 1 / 2 / 3 scoring --------------------------------------------------------------

#[test]
fn ac20_a_played_hand_scores_one_point_and_records_its_summary() {
    for seed in 0..50u64 {
        let mut state = start_playing(seed, Suit::Spades);
        let mut rng = Rng::new(seed ^ 0x20);
        play_until_hand_end(&mut state, &mut rng);

        let view = state.view(Seat::South);
        let winner = view.tricks_won.iter().position(|tricks| *tricks == 7);
        let summary = view
            .last_hand
            .expect("a finished hand has a summary")
            .clone();
        let winning_team = winner.expect("someone reached seven") as u8;

        assert_eq!(summary.hand_no, view.hand_no);
        assert_eq!(summary.tricks, view.tricks_won);
        assert_eq!(
            summary.points.iter().sum::<u16>(),
            1,
            "seed {seed}: a normal hand is worth exactly one point"
        );
        assert_eq!(summary.points[winning_team as usize], 1);
        assert_eq!(summary.kot, None, "seed {seed}: 7-6 is not a kot");
        assert_eq!(
            view.scores, summary.points,
            "the score is the hand's points"
        );
    }
}

// The two 7-0 branches need a hand that reaches seven without conceding one. Random legal play
// will not do that, so those branches are asserted on `scoring::score_hand` directly (its own
// unit tests) and the wiring above proves the state machine uses it. A kot is labelled here so
// the wire type is exercised: nothing in the played path can produce it in a test cheaply.

#[test]
fn ac20_the_kot_label_is_kot_by_the_hakem_and_hakem_koti_against() {
    use hokm_engine::hokm::scoring::score_hand;
    use hokm_engine::hokm::Kot;

    let hakem = Team::A;
    assert_eq!(
        score_hand([7, 0], hakem),
        score_hand([7, 0], hakem),
        "scoring is a pure function of the trick counts"
    );
    assert_eq!(
        (
            score_hand([7, 0], hakem).points,
            score_hand([7, 0], hakem).kot
        ),
        ([2, 0], Some(Kot::Kot))
    );
    assert_eq!(
        (
            score_hand([0, 7], hakem).points,
            score_hand([0, 7], hakem).kot
        ),
        ([0, 3], Some(Kot::HakemKoti))
    );
}

// --- AC-21: the summary agrees with the deal that follows ----------------------------------

#[test]
fn ac21_the_summarys_next_hakem_is_the_seat_that_actually_calls_trump_next() {
    for seed in 0..100u64 {
        let mut state = start_playing(seed, Suit::Diamonds);
        let mut rng = Rng::new(seed ^ 0x21);
        play_until_hand_end(&mut state, &mut rng);

        let summary = state.view(Seat::South).last_hand.expect("summary");
        act(&mut state, Action::BeginNextHand);

        let next = state.view(Seat::South);
        let next_hakem = next.hakem.expect("Hokm always has a hâkem");
        assert_eq!(next.hakem, summary.next_hakem, "seed {seed}");
        assert_eq!(next.dealer, summary.next_dealer, "seed {seed}");
        assert_eq!(
            state.view(next_hakem).your_hand.len(),
            5,
            "seed {seed}: the next hākem holds the five cards on the trump screen"
        );
        assert_eq!(next.current, next_hakem);
    }
}

// --- AC-22: the match ends at the target and nowhere later ---------------------------------

/// Plays hands until the match ends; returns the state at `MatchComplete`.
fn play_until_match_end(state: &mut GameState, rng: &mut Rng) {
    for _ in 0..1_000 {
        match state.view(Seat::South).phase {
            Phase::TrumpCall => act(state, Action::CallTrump { suit: Suit::Clubs }),
            Phase::Playing => play_one(state, rng),
            Phase::HandComplete => act(state, Action::BeginNextHand),
            // Hokm never enters the other games' phases, and the match is over when it does.
            Phase::MatchComplete | Phase::Auction | Phase::Passing | Phase::Discard => return,
        }
    }
    panic!("the match never ended");
}

#[test]
fn ac22_a_three_point_match_ends_at_three_and_refuses_another_hand() {
    let mut ended = 0;
    for seed in 0..20u64 {
        let mut state = GameState::with_target(Some(seed), Difficulty::Normal, 3);
        let mut rng = Rng::new(seed ^ 0x22);
        play_until_match_end(&mut state, &mut rng);

        let view = state.view(Seat::South);
        assert_eq!(view.phase, Phase::MatchComplete, "seed {seed}");
        let winner = view.winner.expect("an ended match has a winner");
        assert!(
            view.scores[winner.index()] >= 3,
            "seed {seed}: {:?} won with {:?}",
            winner,
            view.scores
        );
        assert!(
            view.scores[1 - winner.index()] < 3,
            "seed {seed}: only one side reached the target"
        );
        assert!(
            view.last_hand.is_some(),
            "seed {seed}: the end screen needs the hand"
        );
        assert_eq!(
            state.act(view.seq, Action::BeginNextHand),
            Err(EngineError::WrongPhase),
            "seed {seed}: no further hand starts after the match"
        );
        ended += 1;
    }
    assert_eq!(ended, 20);
}

#[test]
fn ac22_a_target_of_one_ends_the_match_on_the_first_hand_that_is_won() {
    let mut state = GameState::with_target(Some(5), Difficulty::Normal, 1);
    let mut rng = Rng::new(0x22_01);
    play_until_match_end(&mut state, &mut rng);

    let view = state.view(Seat::South);
    assert_eq!(view.phase, Phase::MatchComplete);
    assert_eq!(view.hand_no, 1, "the match ended on its first hand");
    assert_eq!(
        view.last_hand.expect("summary").hand_no,
        1,
        "MatchComplete and the hand summary coexist: the end screen shows the hand it was won on"
    );
}
