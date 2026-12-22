//! AC-26 … AC-31: the three bot levels, their strength ladder, their determinism and their
//! information boundary.

use std::process::Command;

use hokm_engine::api::{Difficulty, Engine, Request};
use hokm_engine::bot::think_ms;
use hokm_engine::core::card::Card;
use hokm_engine::core::seat::Seat;
use hokm_engine::games::{AnyAction, AnyState, Game};
use hokm_engine::hokm::bot::for_level;
use hokm_engine::hokm::{Action, GameState, Phase};
use hokm_engine::rng::Rng;

const LEVELS: [Difficulty; 3] = [Difficulty::Easy, Difficulty::Normal, Difficulty::Hard];

fn label(level: Difficulty) -> &'static str {
    match level {
        Difficulty::Easy => "easy",
        Difficulty::Normal => "normal",
        Difficulty::Hard => "hard",
    }
}

/// AC-26: the three policies are genuinely different. On one fixed observation each pair of levels
/// answers differently, for both decisions a level makes (trump call and card play).
#[test]
fn ac26_each_level_makes_its_own_choice() {
    let mut trump_differs = [[false; 3]; 3];
    let mut card_differs = [[false; 3]; 3];
    for seed in 0..400u64 {
        let state = GameState::new_match(Some(seed), Difficulty::Normal);
        let hakem = state.view(Seat::South).hakem;
        let calls = all_trump_calls(&state, hakem);
        let cards = first_trick_cards(seed);
        for (first, second) in [(0, 1), (0, 2), (1, 2)] {
            trump_differs[first][second] |= calls[first] != calls[second];
            card_differs[first][second] |= cards[first] != cards[second];
        }
        if trump_differs.iter().flatten().all(|seen| *seen)
            && card_differs.iter().flatten().all(|seen| *seen)
        {
            break;
        }
    }
    for (first, second) in [(0, 1), (0, 2), (1, 2)] {
        assert!(
            trump_differs[first][second],
            "{} and {} call the same trump on every sampled deal",
            label(LEVELS[first]),
            label(LEVELS[second])
        );
        assert!(
            card_differs[first][second],
            "{} and {} pick the same card on every sampled deal",
            label(LEVELS[first]),
            label(LEVELS[second])
        );
    }
}

/// Every level's trump call on the same deal, at the same seat and sequence.
fn all_trump_calls(state: &GameState, hakem: Seat) -> [hokm_engine::core::card::Suit; 3] {
    let observation = state.observe(hakem);
    LEVELS.map(|level| {
        for_level(level).call_trump(&observation, &mut Rng::derive(state.seed(), 0, hakem))
    })
}

/// Every level's card on the same first-trick observation: the trump call and the three preceding
/// plays are made by one fixed policy, so all three levels see an identical table.
fn first_trick_cards(seed: u64) -> [Card; 3] {
    let mut state = GameState::new_match(Some(seed), Difficulty::Normal);
    let hakem = state.view(Seat::South).hakem;
    let suit = for_level(Difficulty::Normal)
        .call_trump(&state.observe(hakem), &mut Rng::derive(seed, 0, hakem));
    state
        .act(state.seq(), Action::CallTrump { suit })
        .expect("trump call");

    let mut seen = [Card::new(hokm_engine::core::card::Rank::Two, suit); 3];
    for (index, level) in LEVELS.iter().enumerate() {
        let view = state.view(Seat::South);
        let seat = view.current;
        let legal = state.view(seat).legal;
        let observation = state.observe(seat);
        seen[index] =
            for_level(*level).choose(&observation, &legal, &mut Rng::derive(seed, 1, seat));
        // Advance with the same fixed policy for every level, so the table is unchanged.
        let card = for_level(Difficulty::Normal).choose(
            &observation,
            &legal,
            &mut Rng::derive(seed, 1, seat),
        );
        state
            .act(state.seq(), Action::PlayCard { card })
            .expect("legal play");
    }
    seen
}

/// AC-29: normal and hard never produce an illegal decision over a few hundred bot-only hands.
#[test]
fn ac29_bots_never_play_an_illegal_card() {
    for level in [Difficulty::Normal, Difficulty::Hard] {
        for seed in 0..300u64 {
            assert_eq!(
                rejected_decisions(seed, level),
                0,
                "{} made an illegal or impossible decision on deal {seed}",
                label(level)
            );
        }
    }
}

/// One bot-only hand; returns how many decisions the engine rejected (must be 0).
fn rejected_decisions(seed: u64, level: Difficulty) -> u32 {
    let mut state = GameState::new_match(Some(seed), level);
    let mut rejected = 0;
    loop {
        let view = state.view(Seat::South);
        if matches!(view.phase, Phase::HandComplete | Phase::MatchComplete) {
            break;
        }
        let Some(turn) = state.bot_turn(level) else {
            return rejected + 1;
        };
        let AnyAction::Hokm(action) = turn.action else {
            panic!("a Hokm bot returns a Hokm action");
        };
        if state.act(state.seq(), action).is_err() {
            rejected += 1;
        }
    }
    rejected
}

/// AC-30: every decision is presented between 350 ms and 1.5 s, over 10⁴ derived samples.
#[test]
fn ac30_think_time_stays_inside_the_presentation_window() {
    let mut values = std::collections::BTreeSet::new();
    for index in 0..10_000u32 {
        let seat = Seat::ALL[index as usize % Seat::ALL.len()];
        let think = think_ms(u64::from(index) * 7 + 1, index, seat);
        assert!(
            (350..=1_500).contains(&think),
            "think_ms={think} outside 350..=1500 for sample {index}"
        );
        values.insert(think);
    }
    assert!(
        values.len() > 1_000,
        "think time must actually vary, saw only {} distinct values",
        values.len()
    );
}

/// AC-31: the observation carries the seat's own hand plus public history, and no hidden hand.
#[test]
fn ac31_observation_json_has_only_own_hand() {
    let mut state = GameState::new_match(Some(11), Difficulty::Normal);
    for _ in 0..6 {
        let seat = state.view(Seat::South).current;
        let json = serde_json::to_string(&state.observe(seat)).expect("observation serialises");
        let own = state.view(seat).your_hand;
        assert!(
            !json.contains("\"hands\"") && !json.contains("\"deck\""),
            "the observation must not carry other hands or the undealt deck: {json}"
        );
        // Exactly one hand: the seat's own, card for card.
        let hand_field = json
            .split("\"hand\":[")
            .nth(1)
            .and_then(|rest| rest.split(']').next())
            .expect("hand field");
        assert_eq!(
            hand_field.matches("\"rank\"").count(),
            own.len(),
            "the observation exposes exactly one hand: {json}"
        );
        for card in &own {
            let needle = format!(
                "{{\"rank\":\"{}\",\"suit\":\"{}\"}}",
                card.rank.glyph(),
                card.suit
            );
            assert!(
                json.contains(&needle),
                "own card {card} missing from {json}"
            );
        }
        // Public history: the observation carries every card played this hand, with its seat.
        assert!(json.contains("\"played\":["));
        assert_eq!(
            json.matches("\"seat\":\"").count().saturating_sub(1),
            state.played().len(),
            "one seat field per played card, plus the observer's own seat"
        );
        let turn = state
            .bot_turn(Difficulty::Hard)
            .expect("a decision is offered");
        let AnyAction::Hokm(action) = turn.action else {
            panic!("a Hokm bot returns a Hokm action");
        };
        state.act(state.seq(), action).expect("legal decision");
    }
}

/// The bot sources never name the engine state or reach for the other hands (the AC-31 grep gate).
#[test]
fn ac31_bot_module_never_names_the_game_state() {
    let source = std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/src/bot"))
        .expect("bot sources")
        .filter_map(|entry| entry.ok())
        .map(|entry| std::fs::read_to_string(entry.path()).unwrap_or_default())
        .collect::<Vec<_>>()
        .join("\n");
    assert!(
        !source.contains("GameState"),
        "a policy must not name the engine state"
    );
    assert!(
        !source.contains(".hands"),
        "a policy must not reach for the other hands"
    );
}

/// The engine answers `BotTurn` only for a bot's seat, and polling never mutates or changes.
#[test]
fn bot_turn_answers_only_for_bots_and_never_mutates() {
    let mut engine = Engine::default();
    engine
        .handle(Request::StartMatch {
            game: Game::Hokm,
            seed: Some(5),
            difficulty: Difficulty::Hard,
        })
        .expect("start");
    let before = engine.handle(Request::View).expect("view").view;
    let first = engine.handle(Request::BotTurn).expect("bot turn");
    let second = engine.handle(Request::BotTurn).expect("bot turn");
    assert_eq!(first, second, "polling is idempotent");
    assert_eq!(first.view, before, "polling never mutates");
    let current = match &before.state {
        AnyState::Hokm(state) => state.current,
        other => panic!("expected a Hokm state, got {other:?}"),
    };
    match first.bot {
        None => assert_eq!(current, Seat::South, "the human's turn offers no bot move"),
        Some(turn) => {
            assert_ne!(current, Seat::South);
            assert!(matches!(turn.action, AnyAction::Hokm(_)));
            assert_eq!(turn.level, Difficulty::Hard);
            assert!((350..=1_500).contains(&turn.think_ms));
        }
    }
}

/// AC-27, easy pairings: the harness reports 0 illegal decisions and the ordering holds with a CI
/// that excludes 50%.
#[test]
#[cfg_attr(
    debug_assertions,
    ignore = "1000-deal strength gate: cargo test --release --test bots_ac"
)]
fn ac27_easy_pairings_meet_the_ordering_and_ci_contract() {
    let output = run_sim(1_000);
    let rows = parse(&output);
    for (pairing, stronger, floor) in [("easy:normal", "normal", 0.60), ("easy:hard", "hard", 0.65)]
    {
        let row = rows
            .iter()
            .find(|row| row.name == pairing)
            .unwrap_or_else(|| panic!("no {pairing} row in\n{output}"));
        assert_eq!(row.illegal, 0, "{pairing} had illegal decisions");
        assert!(
            row.rate_b >= floor,
            "{stronger} must beat easy at ≥{floor:.2}, measured {:.4}",
            row.rate_b
        );
        assert!(
            row.lo_b > 0.5,
            "{pairing} CI must exclude 50%, got [{:.4}, {:.4}]",
            row.lo_b,
            row.hi_b
        );
        assert!(row.rate_a < row.rate_b, "{pairing} rates must be ordered");
    }
}

/// AC-27 contract for the remaining pairing: **hard-beats-normal ≥ 54%**, CI excluding 50%.
/// Measured 0.5845 at 1000 deals x 2 sides. The 1000-deal strength gate runs release-only:
/// a debug build of the sim takes minutes and proves nothing extra.
#[test]
#[cfg_attr(
    debug_assertions,
    ignore = "1000-deal strength gate: cargo test --release --test bots_ac"
)]
fn ac27_hard_beats_normal_by_the_contract() {
    let output = run_sim(1_000);
    let rows = parse(&output);
    let row = rows
        .iter()
        .find(|row| row.name == "normal:hard")
        .expect("normal:hard row");
    assert_eq!(row.illegal, 0);
    assert!(
        row.rate_b >= 0.54,
        "hard must beat normal at ≥0.54, measured {:.4} (CI [{:.4}, {:.4}])",
        row.rate_b,
        row.lo_b,
        row.hi_b
    );
    assert!(
        row.lo_b > 0.5,
        "CI must exclude 50%, got [{:.4}, {:.4}]",
        row.lo_b,
        row.hi_b
    );
}

/// AC-28: the same seed and pairings print byte-identical output (deal hash and every rate).
#[test]
fn ac28_a_seeded_run_is_byte_identical() {
    let first = run_sim(120);
    let second = run_sim(120);
    assert_eq!(first, second, "two seeded runs must print the same bytes");
    assert!(
        first.contains("illegal") && first.contains("deal_hash"),
        "the table must carry the illegal count and the deal hash:\n{first}"
    );
}

fn run_sim(deals: u32) -> String {
    let output = Command::new(env!("CARGO_BIN_EXE_sim"))
        .args(["--deals", &deals.to_string(), "--seed", "42"])
        .output()
        .expect("the sim binary runs");
    assert!(
        output.status.success(),
        "sim failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).expect("sim prints utf-8")
}

struct Row {
    name: String,
    rate_a: f64,
    rate_b: f64,
    lo_b: f64,
    hi_b: f64,
    illegal: u64,
}

/// Reads the stable table: each rate row is `pairing games wins_a wins_b rate_a a_lo a_hi rate_b
/// b_lo b_hi illegal deal_hash`, whitespace-separated.
fn parse(output: &str) -> Vec<Row> {
    output
        .lines()
        .filter(|line| line.contains(':'))
        .filter_map(|line| {
            let fields: Vec<&str> = line.split_whitespace().collect();
            if fields.len() < 12 {
                return None;
            }
            Some(Row {
                name: fields[0].to_string(),
                rate_a: fields[4].parse().ok()?,
                rate_b: fields[7].parse().ok()?,
                lo_b: fields[8].parse().ok()?,
                hi_b: fields[9].parse().ok()?,
                illegal: fields[10].parse().ok()?,
            })
        })
        .collect()
}
