//! Seeded bot-strength simulation (AC-26…AC-29, plan D4/D5).
//!
//! Every seat is a bot. Each deal is played twice with the two levels swapped between the sides,
//! so the cards and the hâkem favour each level once and cancel; what is left is the policy.
//!
//! Determinism: integer-only RNG streams, no `HashMap`, no clock, no thread scheduling, and floats
//! appear only in the final table as `{:.4}` — so two runs of the same command print the same
//! bytes (AC-28).

use hokm_engine::api::{bot_turn, Difficulty, Phase};
use hokm_engine::core::card::Card;
use hokm_engine::core::seat::Seat;
use hokm_engine::hokm::{deal, GameState, TRICKS_TO_WIN_HAND};
use hokm_engine::shelem;

/// FNV-1a 64: the deal fingerprint, stable across platforms and versions.
const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

/// Which game's simulation to run. `hokm` is the default so the shipped command is unchanged.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Sim {
    Hokm,
    Shelem,
}

struct Args {
    deals: u64,
    seed: u64,
    pairings: Vec<(Difficulty, Difficulty)>,
    game: Sim,
}

impl Default for Args {
    fn default() -> Self {
        Self {
            deals: 1_000,
            seed: 42,
            pairings: vec![
                (Difficulty::Easy, Difficulty::Normal),
                (Difficulty::Normal, Difficulty::Hard),
                (Difficulty::Easy, Difficulty::Hard),
            ],
            game: Sim::Hokm,
        }
    }
}

struct Row {
    name: String,
    games: u64,
    /// Wins by level: `[first named, second named]`.
    wins: [u64; 2],
    illegal: u64,
    deal_hash: u64,
}

/// A Shelem pairing's row (AC-30): the hand win rate, plus the contract each level took and made.
struct ShelemRow {
    name: String,
    games: u64,
    wins: [u64; 2],
    illegal: u64,
    /// Hands whose auction never named a declarer, and hands that never reached a summary.
    no_declarer: u64,
    no_outcome: u64,
    /// Contracts played by each level, and how many of them were made.
    contracts: [u64; 2],
    made: [u64; 2],
    bid_sum: [u64; 2],
    deal_hash: u64,
}

fn main() {
    let args = parse(std::env::args().skip(1));
    match args.game {
        Sim::Hokm => {
            let rows: Vec<Row> = args
                .pairings
                .iter()
                .map(|&(first, second)| play_pairing(args.seed, args.deals, first, second))
                .collect();
            println!("varagh hokm sim");
            println!("deals {}", args.deals);
            println!("seed {}", args.seed);
            print_table(&rows);
        }
        Sim::Shelem => {
            let rows: Vec<ShelemRow> = args
                .pairings
                .iter()
                .map(|&(first, second)| play_shelem_pairing(args.seed, args.deals, first, second))
                .collect();
            println!("varagh shelem sim");
            println!("deals {}", args.deals);
            println!("seed {}", args.seed);
            print_shelem_table(&rows);
        }
    }
}

fn play_pairing(seed: u64, deals: u64, first: Difficulty, second: Difficulty) -> Row {
    let mut wins = [0u64; 2];
    let mut illegal = 0u64;
    let mut hash = FNV_OFFSET;
    for index in 0..deals {
        let deal_seed = seed.wrapping_add(index);
        // The same deal twice, sides swapped: a deal that favours a seat favours each level once.
        for levels in [[first, second], [second, first]] {
            let (winner, bad) = play_hand(deal_seed, levels);
            illegal += bad;
            if let Some(team) = winner {
                wins[usize::from(levels[team] == second)] += 1;
            }
        }
        hash = hash_deal(hash, deal_seed);
    }
    Row {
        name: format!("{}:{}", label(first), label(second)),
        games: deals.saturating_mul(2),
        wins,
        illegal,
        deal_hash: hash,
    }
}

/// Plays one hand with the seats on each team driven by their level; returns the winning team and
/// how many decisions the engine rejected (a policy bug, so the count must stay 0 — AC-26).
fn play_hand(deal_seed: u64, levels: [Difficulty; 2]) -> (Option<usize>, u64) {
    // The match-level difficulty is a label only; each decision is passed its own seat's level.
    let mut state = GameState::new_match(Some(deal_seed), levels[0]);
    let mut illegal = 0;
    loop {
        let view = state.view(Seat::South);
        match view.phase {
            Phase::TrumpCall | Phase::Playing => {
                let seat = view.current;
                let Some(turn) = bot_turn(&state, seat, levels[seat.team().index()]) else {
                    illegal += 1; // no decision offered on a seat that is on turn
                    break;
                };
                if state.act(view.seq, turn.action).is_err() {
                    illegal += 1;
                    break;
                }
            }
            // One deal = one hand; the next hand belongs to a different deal. Hokm never enters the
            // Shelem or Bidel phases (the other sims are T10 and T7), but the shared enum can.
            Phase::HandComplete | Phase::MatchComplete => break,
            Phase::Auction | Phase::Passing | Phase::Discard => break,
        }
    }
    let view = state.view(Seat::South);
    let winner = view
        .tricks_won
        .iter()
        .position(|tricks| *tricks >= TRICKS_TO_WIN_HAND);
    (winner, illegal)
}

/// Plays one Shelem hand per deal: the auction, the exchange and the thirteen tricks, all bot.
fn play_shelem_hand(deal_seed: u64, levels: [Difficulty; 2]) -> ShelemOutcome {
    let mut state = shelem::GameState::new_match(Some(deal_seed), levels[0]);
    let mut outcome = ShelemOutcome::default();
    loop {
        let view = state.view(Seat::South);
        match view.phase {
            Phase::Auction | Phase::Discard | Phase::Playing => {
                let seat = view.current;
                let Some(turn) = state.bot_turn(seat, levels[seat.team().index()]) else {
                    outcome.illegal += 1; // no decision offered on a seat that is on turn
                    return outcome;
                };
                if state.act(view.seq, turn.action).is_err() {
                    outcome.illegal += 1;
                    return outcome;
                }
            }
            Phase::HandComplete | Phase::MatchComplete => break,
            // Hokm's opening phase and Bidel's exchange; a Shelem hand never has one.
            Phase::TrumpCall | Phase::Passing => return outcome,
        }
    }

    let view = state.view(Seat::South);
    let Some(summary) = view.last_hand else {
        outcome.no_outcome = 1;
        return outcome;
    };
    let Some(hand) = summary.shelem else {
        outcome.no_declarer = 1;
        return outcome;
    };
    let team = hand.declarer.team().index();
    outcome.winner = Some(usize::from(summary.points[0] < summary.points[1]));
    outcome.declarer_level = Some(team);
    outcome.bid = Some(hand.bid);
    outcome.made = Some(hand.made);
    outcome
}

#[derive(Default)]
struct ShelemOutcome {
    winner: Option<usize>,
    declarer_level: Option<usize>,
    bid: Option<u16>,
    made: Option<bool>,
    illegal: u64,
    no_declarer: u64,
    no_outcome: u64,
}

fn play_shelem_pairing(seed: u64, deals: u64, first: Difficulty, second: Difficulty) -> ShelemRow {
    let mut row = ShelemRow {
        name: format!("{}:{}", label(first), label(second)),
        games: 0,
        wins: [0, 0],
        illegal: 0,
        no_declarer: 0,
        no_outcome: 0,
        contracts: [0, 0],
        made: [0, 0],
        bid_sum: [0, 0],
        deal_hash: FNV_OFFSET,
    };
    for index in 0..deals {
        let deal_seed = seed.wrapping_add(index);
        // The same deal twice, sides swapped: the cards and the dealer favour each level once.
        for levels in [[first, second], [second, first]] {
            let outcome = play_shelem_hand(deal_seed, levels);
            row.games += 1;
            row.illegal += outcome.illegal;
            row.no_declarer += outcome.no_declarer;
            row.no_outcome += outcome.no_outcome;
            if let Some(team) = outcome.winner {
                row.wins[usize::from(levels[team] == second)] += 1;
            }
            if let (Some(team), Some(bid), Some(made)) =
                (outcome.declarer_level, outcome.bid, outcome.made)
            {
                let level = usize::from(levels[team] == second);
                row.contracts[level] += 1;
                row.bid_sum[level] += u64::from(bid);
                if made {
                    row.made[level] += 1;
                }
            }
        }
        row.deal_hash = hash_deal(row.deal_hash, deal_seed);
    }
    row
}

fn print_shelem_table(rows: &[ShelemRow]) {
    println!();
    println!(
        "pairing      games  wins_a  wins_b  rate_a  a_lo    a_hi    rate_b  b_lo    b_hi    \
         illegal  no_decl  no_out  made_a  made_b  bid_a   bid_b   deal_hash"
    );
    for row in rows {
        let (a_lo, a_hi) = wilson(row.wins[0], row.games);
        let (b_lo, b_hi) = wilson(row.wins[1], row.games);
        let per = |count: u64, total: u64| {
            if total == 0 {
                0.0
            } else {
                count as f64 / total as f64
            }
        };
        println!(
            "{:<12} {:>6} {:>7} {:>7} {:>7.4} {:>7.4} {:>7.4} {:>7.4} {:>7.4} {:>7.4} {:>8} \
             {:>8} {:>7} {:>7.4} {:>7.4} {:>7.2} {:>7.2}  0x{:016x}",
            row.name,
            row.games,
            row.wins[0],
            row.wins[1],
            row.wins[0] as f64 / row.games as f64,
            a_lo,
            a_hi,
            row.wins[1] as f64 / row.games as f64,
            b_lo,
            b_hi,
            row.illegal,
            row.no_declarer,
            row.no_outcome,
            per(row.made[0], row.contracts[0]),
            per(row.made[1], row.contracts[1]),
            per(row.bid_sum[0], row.contracts[0]),
            per(row.bid_sum[1], row.contracts[1]),
            row.deal_hash,
        );
    }
}

fn hash_deal(hash: u64, deal_seed: u64) -> u64 {
    let mut hash = hash;
    for Card { rank, suit } in deal::deck_for(deal_seed, 1) {
        for byte in [rank as u8, suit as u8] {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(FNV_PRIME);
        }
    }
    hash
}

/// Wilson score interval for `wins / games` at 95%. The normal approximation fails exactly where
/// these rates live (well away from 0.5 but with finite `n`), and this one never leaves 0..=1.
fn wilson(wins: u64, games: u64) -> (f64, f64) {
    if games == 0 {
        return (0.0, 1.0);
    }
    let n = games as f64;
    let p = wins as f64 / n;
    let z = 1.959_963_984_540_054_f64; // 97.5th percentile of the standard normal
    let z2 = z * z;
    let denominator = 1.0 + z2 / n;
    let centre = (p + z2 / (2.0 * n)) / denominator;
    let spread = z * (p * (1.0 - p) / n + z2 / (4.0 * n * n)).sqrt() / denominator;
    ((centre - spread).max(0.0), (centre + spread).min(1.0))
}

fn print_table(rows: &[Row]) {
    println!();
    println!(
        "pairing      games  wins_a  wins_b  rate_a  a_lo    a_hi    rate_b  b_lo    b_hi    \
         illegal  deal_hash"
    );
    for row in rows {
        let (a_lo, a_hi) = wilson(row.wins[0], row.games);
        let (b_lo, b_hi) = wilson(row.wins[1], row.games);
        println!(
            "{:<12} {:>6} {:>7} {:>7} {:>7.4} {:>7.4} {:>7.4} {:>7.4} {:>7.4} {:>7.4} {:>8}  \
             0x{:016x}",
            row.name,
            row.games,
            row.wins[0],
            row.wins[1],
            row.wins[0] as f64 / row.games as f64,
            a_lo,
            a_hi,
            row.wins[1] as f64 / row.games as f64,
            b_lo,
            b_hi,
            row.illegal,
            row.deal_hash,
        );
    }
}

fn parse(raw: impl Iterator<Item = String>) -> Args {
    let mut args = Args::default();
    let mut raw = raw;
    while let Some(flag) = raw.next() {
        match flag.as_str() {
            "--deals" => args.deals = number(raw.next()),
            "--seed" => args.seed = number(raw.next()),
            "--pairings" => args.pairings = pairing_list(&raw.next().unwrap_or_default()),
            "--game" => args.game = game(raw.next().as_deref()),
            other => fail(&format!("unknown argument: {other}")),
        }
    }
    args
}

fn number(value: Option<String>) -> u64 {
    match value.as_deref().map(str::parse) {
        Some(Ok(parsed)) => parsed,
        _ => fail("expected a number after --deals / --seed"),
    }
}

fn pairing_list(spec: &str) -> Vec<(Difficulty, Difficulty)> {
    spec.split(',')
        .filter(|part| !part.is_empty())
        .map(|part| match part.split_once(':') {
            Some((first, second)) => (level(first), level(second)),
            None => fail(&format!("pairing needs first:second, got {part}")),
        })
        .collect()
}

fn game(name: Option<&str>) -> Sim {
    match name {
        Some("hokm") => Sim::Hokm,
        Some("shelem") => Sim::Shelem,
        _ => fail("expected hokm or shelem after --game"),
    }
}

fn level(name: &str) -> Difficulty {
    match name {
        "easy" => Difficulty::Easy,
        "normal" => Difficulty::Normal,
        "hard" => Difficulty::Hard,
        other => fail(&format!("unknown level: {other}")),
    }
}

fn label(level: Difficulty) -> &'static str {
    match level {
        Difficulty::Easy => "easy",
        Difficulty::Normal => "normal",
        Difficulty::Hard => "hard",
    }
}

fn fail(message: &str) -> ! {
    eprintln!("sim: {message}");
    eprintln!(
        "usage: sim [--game hokm|shelem] [--deals N] [--seed S] \
         [--pairings easy:normal,normal:hard,easy:hard]"
    );
    std::process::exit(2)
}
