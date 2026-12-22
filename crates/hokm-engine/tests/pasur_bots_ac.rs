//! T8: the Pasur levels play legally, answer deterministically and differ measurably over 1000
//! deals.

use std::process::Command;

use hokm_engine::api::Difficulty;
use hokm_engine::bot::think_ms;
use hokm_engine::core::seat::Seat;
use hokm_engine::games::AnyAction;
use hokm_engine::pasur::{Action, GameState, Phase};

const LEVELS: [Difficulty; 3] = [Difficulty::Easy, Difficulty::Normal, Difficulty::Hard];

fn label(level: Difficulty) -> &'static str {
    match level {
        Difficulty::Easy => "easy",
        Difficulty::Normal => "normal",
        Difficulty::Hard => "hard",
    }
}

fn seat_for_rng(seat: u8) -> Seat {
    if seat == 0 {
        Seat::South
    } else {
        Seat::North
    }
}

/// Plays one full Pasur match, both seats on `level`, and checks every bot turn against the
/// engine's own offer and the shared think-time derivation.
fn play_match(seed: u64, level: Difficulty) -> (u64, u64, u64) {
    let mut state = GameState::new_match(Some(seed), level);
    let mut refused = 0;
    let mut decisions = 0;
    let mut deals = 0;
    loop {
        let view = state.view(0);
        match view.phase {
            Phase::MatchComplete => break,
            Phase::DealComplete => {
                deals += 1;
                if state.act(state.seq(), Action::BeginNextDeal).is_err() {
                    refused += 1;
                    break;
                }
            }
            Phase::Playing => {
                let seat = view.current;
                let Some(turn) = state.bot_turn(level) else {
                    refused += 1;
                    break;
                };
                assert_eq!(turn.level, level);
                assert_eq!(
                    turn.think_ms,
                    think_ms(state.seed(), state.seq(), seat_for_rng(seat)),
                    "think_ms derives from (seed, seq, seat) with 0 -> South and 1 -> North"
                );
                assert!((350..=1_500).contains(&turn.think_ms));
                let AnyAction::Pasur(action) = turn.action else {
                    panic!("a Pasur bot returns a Pasur action");
                };
                if let Action::PlayCard { card, take } = &action {
                    let legal = state.legal_moves(seat);
                    assert!(
                        legal
                            .iter()
                            .any(|offer| offer.card == *card && offer.take == *take),
                        "{} played an offer outside legal_moves on deal {seed}: {:?}",
                        label(level),
                        action
                    );
                }
                if state.act(state.seq(), action).is_err() {
                    refused += 1;
                }
                decisions += 1;
                assert!(
                    decisions < 5_000,
                    "{} did not finish the match for deal {seed}",
                    label(level)
                );
            }
        }
    }
    let view = state.view(0);
    assert_eq!(view.phase, Phase::MatchComplete);
    let winner = view.winner.expect("the win carries its winner");
    assert_ne!(view.scores[0], view.scores[1], "the match ends only apart");
    assert_eq!(
        winner,
        if view.scores[0] > view.scores[1] {
            0
        } else {
            1
        }
    );
    assert!(view.scores[usize::from(winner)] >= view.target);
    (refused, decisions, deals.max(1))
}

/// Every level answers from the engine's own offer and completes a match with no refusal or stall.
#[test]
fn pasur_levels_play_legal_full_matches_without_refusals() {
    for level in LEVELS {
        for seed in 0..40u64 {
            let (refused, decisions, deals) = play_match(seed, level);
            assert_eq!(
                refused,
                0,
                "{} was refused or stalled on deal {seed}",
                label(level)
            );
            assert!(
                decisions > 50,
                "{} finished {seed} in {decisions} decisions",
                label(level)
            );
            assert!(
                deals <= 20,
                "{} needed {deals} deals to reach 62 on seed {seed}",
                label(level)
            );
        }
    }
}

/// The bot's choice depends on (seed, seq, seat) and nothing else: polling it twice returns the
/// same move, and two matches with the same seed follow the same decisions.
#[test]
fn pasur_bot_turns_are_deterministic() {
    for level in LEVELS {
        let mut first = GameState::new_match(Some(17), level);
        let mut second = GameState::new_match(Some(17), level);
        for _ in 0..80 {
            let view = first.view(0);
            if view.phase != Phase::Playing {
                if view.phase == Phase::DealComplete {
                    first
                        .act(first.seq(), Action::BeginNextDeal)
                        .expect("next deal");
                    second
                        .act(second.seq(), Action::BeginNextDeal)
                        .expect("next deal");
                    continue;
                }
                break;
            }
            let left = first.bot_turn(level).expect("a decision is offered");
            let again = first.bot_turn(level).expect("polling is repeatable");
            assert_eq!(left, again, "polling changed the bot's choice");
            let right = second.bot_turn(level).expect("a decision is offered");
            assert_eq!(left, right, "the same seed chose differently");
            let AnyAction::Pasur(action) = left.action else {
                panic!("a Pasur bot returns a Pasur action");
            };
            first.act(first.seq(), action.clone()).expect("legal play");
            second.act(second.seq(), action).expect("legal play");
        }
    }
}

/// The same seed prints the same bytes.
#[test]
fn pasur_the_simulation_is_byte_identical() {
    let first = sim(&["--game", "pasur", "--deals", "120", "--seed", "7"]);
    let second = sim(&["--game", "pasur", "--deals", "120", "--seed", "7"]);
    assert_eq!(first, second, "two runs of the same command differ");
    assert!(
        first.contains("varagh pasur sim"),
        "the table knows its game"
    );
}

/// Over 1000 deals the ladder holds: hard beats normal, normal beats easy, easy loses clearly to
/// hard, and nothing is refused. Release-only: the 1000-deal table is a release gate.
#[test]
#[cfg_attr(debug_assertions, ignore = "the 1000-deal table is a release gate")]
fn pasur_the_levels_differ_over_a_thousand_deals() {
    let rows = sim_rows(&["--game", "pasur", "--deals", "1000", "--seed", "42"]);
    for (pairing, stronger, floor) in [
        ("easy:normal", "normal", 0.60),
        ("normal:hard", "hard", 0.54),
        ("easy:hard", "hard", 0.65),
    ] {
        let row = rows
            .iter()
            .find(|row| row.name == pairing)
            .unwrap_or_else(|| panic!("no {pairing} row in {rows:?}"));
        assert_eq!(row.illegal, 0, "{pairing} had illegal decisions");
        assert_eq!(row.games, 2000, "{pairing}: 1000 deals x 2 sides");
        assert!(
            row.rate_b >= floor,
            "{stronger} must beat {pairing} at >={floor:.2}, measured {:.4}",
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

#[derive(Debug)]
struct Row {
    name: String,
    games: u64,
    rate_a: f64,
    rate_b: f64,
    lo_b: f64,
    hi_b: f64,
    illegal: u64,
}

fn sim(args: &[&str]) -> String {
    let output = Command::new(env!("CARGO_BIN_EXE_sim"))
        .args(args)
        .output()
        .expect("the sim binary runs");
    assert!(
        output.status.success(),
        "sim failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).expect("sim prints utf-8")
}

/// Reads the Pasur table: `pairing games wins_a wins_b draws rate_a a_lo a_hi rate_b b_lo b_hi
/// illegal deal_hash`.
fn sim_rows(args: &[&str]) -> Vec<Row> {
    let text = sim(args);
    let mut rows = Vec::new();
    for line in text.lines() {
        let columns: Vec<&str> = line.split_whitespace().collect();
        if columns.len() != 13 || !columns[0].contains(':') {
            continue;
        }
        let number = |index: usize| -> f64 {
            columns[index]
                .parse()
                .unwrap_or_else(|_| panic!("column {index} of {line:?} is not a number"))
        };
        let count = |index: usize| -> u64 {
            columns[index]
                .parse()
                .unwrap_or_else(|_| panic!("column {index} of {line:?} is not a count"))
        };
        rows.push(Row {
            name: columns[0].to_string(),
            games: count(1),
            rate_a: number(5),
            rate_b: number(8),
            lo_b: number(9),
            hi_b: number(10),
            illegal: count(11),
        });
    }
    assert_eq!(rows.len(), 3, "one row per pairing: {text}");
    rows
}
