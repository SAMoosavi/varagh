//! AC-15: the Bidel levels play legally, differ measurably over 1000 deals, and simulate
//! byte-identically.

use std::process::Command;

use hokm_engine::api::Difficulty;
use hokm_engine::bidel::{GameState, Phase};
use hokm_engine::core::seat::Seat;
use hokm_engine::games::AnyAction;

const LEVELS: [Difficulty; 3] = [Difficulty::Easy, Difficulty::Normal, Difficulty::Hard];

fn label(level: Difficulty) -> &'static str {
    match level {
        Difficulty::Easy => "easy",
        Difficulty::Normal => "normal",
        Difficulty::Hard => "hard",
    }
}

/// Plays one bot-only Bidel hand to the summary: how many decisions the engine refused (a policy
/// bug, so it must stay 0) and how many it took.
fn play_hand(seed: u64, level: Difficulty) -> (u64, u32) {
    let mut state = GameState::new_match(Some(seed), level);
    let mut refused = 0;
    let mut decisions = 0;
    loop {
        let view = state.view(Seat::South);
        if matches!(view.phase, Phase::HandComplete | Phase::MatchComplete) {
            break;
        }
        // A seat on turn in a decision phase always has a decision: anything else is a stall.
        let Some(turn) = state.bot_turn(level) else {
            return (refused + 1, decisions);
        };
        let AnyAction::Bidel(action) = turn.action else {
            panic!("a Bidel bot returns a Bidel action");
        };
        if state.act(state.seq(), action).is_err() {
            refused += 1;
        }
        decisions += 1;
        assert!(decisions < 200, "a hand is at most a few dozen decisions");
    }
    assert!(
        state.view(Seat::South).last_hand.is_some(),
        "the hand reached a summary"
    );
    (refused, decisions)
}

/// AC-15: every level answers from the engine's own offer — the pass and the card — with no
/// refusal and no stall.
#[test]
fn ac15_every_level_passes_and_plays_without_a_single_refusal() {
    for level in LEVELS {
        for seed in 0..120u64 {
            let (refused, decisions) = play_hand(seed, level);
            assert_eq!(
                refused,
                0,
                "{} was refused or stalled on deal {seed}",
                label(level)
            );
            assert!(
                decisions > 50,
                "{} finished {seed} in {decisions} decisions, which cannot be a full hand",
                label(level)
            );
        }
    }
}

/// AC-15: the ladder holds over 1000 deals — hard takes fewer penalty points than normal, normal
/// fewer than easy, and nothing is refused. Release-only: the 1000-deal table is a release gate.
#[test]
#[cfg_attr(debug_assertions, ignore = "the 1000-deal table is a release gate")]
fn ac15_the_levels_differ_over_a_thousand_deals() {
    let rows = sim_rows(&["--game", "bidel", "--deals", "1000", "--seed", "42"]);
    let find = |name: &str| {
        rows.iter()
            .find(|row| row.level == name)
            .unwrap_or_else(|| panic!("the table has a {name} row: {rows:?}"))
    };
    let easy = find("easy");
    let normal = find("normal");
    let hard = find("hard");

    assert!(
        hard.penalty < normal.penalty && normal.penalty < easy.penalty,
        "mean penalty must fall with the level: easy {:.4}, normal {:.4}, hard {:.4}",
        easy.penalty,
        normal.penalty,
        hard.penalty
    );
    // AC-15's own bar: the ladder in mean rank, lowest penalty first.
    assert!(
        hard.rank < normal.rank && normal.rank < easy.rank,
        "mean rank must fall with the level: easy {:.4}, normal {:.4}, hard {:.4}",
        easy.rank,
        normal.rank,
        hard.rank
    );
    for row in &rows {
        assert_eq!(row.illegal, 0, "{}: a decision was refused", row.level);
        assert_eq!(row.hands, 4000, "{}: a deal is four hands", row.level);
    }
}

/// AC-15: the same seed prints the same bytes.
#[test]
fn ac15_the_bidel_simulation_is_byte_identical() {
    let first = sim(&["--game", "bidel", "--deals", "120", "--seed", "7"]);
    let second = sim(&["--game", "bidel", "--deals", "120", "--seed", "7"]);
    assert_eq!(first, second, "two runs of the same command differ");
    assert!(
        first.contains("varagh bidel sim"),
        "the table knows its game"
    );
}

#[derive(Debug)]
struct Row {
    level: String,
    hands: u64,
    /// Mean penalty points per hand, each level seated with three normal bots.
    penalty: f64,
    /// Mean rank over the four seats of a hand, 1.0 best.
    rank: f64,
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

/// The bidel table's rows, parsed from the fixed-width columns the binary prints.
fn sim_rows(args: &[&str]) -> Vec<Row> {
    let text = sim(args);
    let mut rows = Vec::new();
    for line in text.lines() {
        let columns: Vec<&str> = line.split_whitespace().collect();
        // level hands mean_penalty mean_rank ahead ahead_rate illegal deal_hash
        if columns.len() != 8 || !LEVELS.iter().any(|level| label(*level) == columns[0]) {
            continue;
        }
        let count = |index: usize| -> u64 {
            columns[index]
                .parse()
                .unwrap_or_else(|_| panic!("column {index} of {line:?} is not a count"))
        };
        rows.push(Row {
            level: columns[0].to_string(),
            hands: count(1),
            penalty: columns[2]
                .parse()
                .unwrap_or_else(|_| panic!("column 2 of {line:?} is not a number")),
            rank: columns[3]
                .parse()
                .unwrap_or_else(|_| panic!("column 3 of {line:?} is not a number")),
            illegal: count(6),
        });
    }
    assert_eq!(rows.len(), 3, "one row per level: {text}");
    rows
}
