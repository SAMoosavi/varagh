//! AC-29 … AC-33: the Shelem bot levels bid and play legally, differ measurably, see only public
//! information, present at the same pace as Hokm, and simulate byte-identically.

use std::process::Command;

use hokm_engine::api::{Difficulty, Phase};
use hokm_engine::core::seat::Seat;
use hokm_engine::shelem::{Action, GameState};

const LEVELS: [Difficulty; 3] = [Difficulty::Easy, Difficulty::Normal, Difficulty::Hard];

fn label(level: Difficulty) -> &'static str {
    match level {
        Difficulty::Easy => "easy",
        Difficulty::Normal => "normal",
        Difficulty::Hard => "hard",
    }
}

/// Plays one bot-only Shelem hand from the deal to the summary; returns the decisions the engine
/// rejected (a policy bug, so it must stay 0) and how many phases the hand went through.
fn play_hand(seed: u64, level: Difficulty) -> (u64, u32) {
    let mut state = GameState::new_match(Some(seed), level);
    let mut rejected = 0;
    let mut decisions = 0;
    loop {
        let view = state.view(Seat::South);
        if matches!(view.phase, Phase::HandComplete | Phase::MatchComplete) {
            break;
        }
        let seat = view.current;
        // A seat on turn in a decision phase always has a decision: anything else is a stall (AC-29).
        let Some(turn) = state.bot_turn(seat, level) else {
            return (rejected + 1, decisions);
        };
        let action = Action::try_from(turn.action).expect("a Shelem bot returns a Shelem action");
        if state.act(view.seq, action).is_err() {
            rejected += 1;
        }
        decisions += 1;
        assert!(decisions < 200, "a hand is at most a few dozen decisions");
    }
    assert!(
        state.view(Seat::South).last_hand.is_some(),
        "the hand reached a summary"
    );
    (rejected, decisions)
}

/// AC-29: every level bids legally, exchanges legally and plays legally, and never stalls.
#[test]
fn ac29_every_level_bids_and_plays_without_a_single_refusal_or_stall() {
    for level in LEVELS {
        for seed in 0..120u64 {
            let (rejected, decisions) = play_hand(seed, level);
            assert_eq!(
                rejected,
                0,
                "{} was refused or stalled on deal {seed}",
                label(level)
            );
            assert!(
                decisions > 30,
                "{} finished {seed} in {decisions} decisions, which cannot be a full hand",
                label(level)
            );
        }
    }
}

/// AC-30: the seeded pairings meet the ladder, and the bidding columns show the levels differ.
/// Release-only: a debug build plays the 1000 deals slowly and proves nothing extra.
#[test]
#[cfg_attr(debug_assertions, ignore = "the 1000-deal table is a release gate")]
fn ac30_the_levels_differ_across_the_whole_game() {
    let rows = sim_rows(&["--game", "shelem", "--deals", "1000", "--seed", "42"]);
    let find = |name: &str| {
        rows.iter()
            .find(|row| row.name == name)
            .unwrap_or_else(|| panic!("the table has a {name} row: {rows:?}"))
    };

    // The ladder: the stronger level wins the pairing, and the interval excludes a coin flip.
    for (row, floor) in [
        (find("easy:normal"), 0.60),
        (find("normal:hard"), 0.54),
        (find("easy:hard"), 0.65),
    ] {
        let stronger = row.rate[1];
        assert!(
            stronger >= floor,
            "{}: the stronger level wins {stronger:.4}, below {floor:.2}",
            row.name
        );
        assert!(
            row.lo[1] > 0.5 && row.hi[0] < 0.5,
            "{}: the rates are not separable from 50% ({:?})",
            row.name,
            row.rate
        );
    }

    // Zero illegal decisions, zero auctions without a declarer, zero hands without a summary.
    for row in &rows {
        assert_eq!(row.illegal, 0, "{}: a decision was refused", row.name);
        assert_eq!(
            row.no_declarer, 0,
            "{}: an auction ended without a declarer",
            row.name
        );
        assert_eq!(row.no_outcome, 0, "{}: a hand never finished", row.name);
    }

    // The bidding columns: easy is wild, normal is eager, hard is selective and accurate.
    let easy = find("easy:normal").made[0];
    let normal = find("normal:hard").made[0];
    let hard = find("normal:hard").made[1];
    assert!(
        easy < normal && normal < hard,
        "declarer made-rates must climb with the level: easy {easy:.3}, normal {normal:.3}, hard {hard:.3}"
    );
    assert!(
        find("easy:normal").bid[0] > find("normal:hard").bid[0] + 3.0,
        "easy must bid further from its hand than normal"
    );
}

/// AC-32: a bid is presented with the same 350 ms – 1.5 s beat as a card, on every level.
#[test]
fn ac32_a_bot_bid_keeps_the_presentation_window() {
    for level in LEVELS {
        let state = GameState::new_match(Some(11), level);
        let seat = state.view(Seat::South).current;
        let turn = state
            .bot_turn(seat, level)
            .expect("a bid opens the auction");
        assert!(
            (350..=1_500).contains(&turn.think_ms),
            "{} bid in {} ms",
            label(level),
            turn.think_ms
        );
    }
}

/// AC-33: the same seed and pairing print the same bytes.
#[test]
fn ac33_the_shelem_simulation_is_byte_identical() {
    let first = sim(&["--game", "shelem", "--deals", "120", "--seed", "7"]);
    let second = sim(&["--game", "shelem", "--deals", "120", "--seed", "7"]);
    assert_eq!(first, second, "two runs of the same command differ");
    assert!(
        first.contains("varagh shelem sim"),
        "the table knows its game"
    );
}

#[derive(Debug)]
struct Row {
    name: String,
    /// Team win rate `[first named, second named]`.
    rate: [f64; 2],
    /// The lower bound of the first level's interval and the upper of the second's.
    lo: [f64; 2],
    hi: [f64; 2],
    illegal: u64,
    no_declarer: u64,
    no_outcome: u64,
    /// Declarer made-rate and mean bid per level.
    made: [f64; 2],
    bid: [f64; 2],
}

fn run_sim(args: &[&str]) -> String {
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

fn sim(args: &[&str]) -> String {
    run_sim(args)
}

/// The shelem table's rows, parsed from the fixed-width columns the binary prints.
fn sim_rows(args: &[&str]) -> Vec<Row> {
    let text = sim(args);
    let mut rows = Vec::new();
    for line in text.lines() {
        let columns: Vec<&str> = line.split_whitespace().collect();
        // pairing games wins_a wins_b rate_a a_lo a_hi rate_b b_lo b_hi illegal no_decl no_out
        // made_a made_b bid_a bid_b deal_hash
        if columns.len() != 18 || !columns[0].contains(':') {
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
            rate: [number(4), number(7)],
            lo: [number(5), number(8)],
            hi: [number(6), number(9)],
            illegal: count(10),
            no_declarer: count(11),
            no_outcome: count(12),
            made: [number(13), number(14)],
            bid: [number(15), number(16)],
        });
    }
    assert_eq!(rows.len(), 3, "three default pairings: {text}");
    rows
}
