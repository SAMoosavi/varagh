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

/// FNV-1a 64: the deal fingerprint, stable across platforms and versions.
const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

struct Args {
    deals: u64,
    seed: u64,
    pairings: Vec<(Difficulty, Difficulty)>,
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

fn main() {
    let args = parse(std::env::args().skip(1));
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
            // Shelem phases (the Shelem sim is T10), but the shared enum can.
            Phase::HandComplete | Phase::MatchComplete => break,
            Phase::Auction | Phase::Discard => break,
        }
    }
    let view = state.view(Seat::South);
    let winner = view
        .tricks_won
        .iter()
        .position(|tricks| *tricks >= TRICKS_TO_WIN_HAND);
    (winner, illegal)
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
    eprintln!("usage: sim [--deals N] [--seed S] [--pairings easy:normal,normal:hard,easy:hard]");
    std::process::exit(2)
}
