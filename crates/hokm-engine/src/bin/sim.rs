//! Seeded bot-strength simulation (AC-26…AC-29, plan D4/D5).
//!
//! Every seat is a bot. Each deal is played twice with the two levels swapped between the sides,
//! so the cards and the hâkem favour each level once and cancel; what is left is the policy.
//!
//! Determinism: integer-only RNG streams, no `HashMap`, no clock, no thread scheduling, and floats
//! appear only in the final table as `{:.4}` — so two runs of the same command print the same
//! bytes (AC-28).
//!
//! `--record <path>` replaces the table with a JSON replay of full matches, one set per level: every
//! seat's deal, the legal set at every decision, the bot's move, each trick's winner, each hand's
//! summary and the final view. `contract/replays/<game>.json` is that output, and
//! `tests/replays.rs` re-plays it through the engine (AC-10) — behaviour, not bytes, is the gate.

use std::fs;

use serde::Serialize;

use hokm_engine::api::{BotTurn, Difficulty, EngineError, Turn, View};
use hokm_engine::bidel;
use hokm_engine::core::card::Card;
use hokm_engine::core::seat::{Seat, SEATS};
use hokm_engine::core::trick::CompletedTrick;
use hokm_engine::games::{AnyAction, AnyState};
use hokm_engine::hokm::{self, sim::Row, GameState};
use hokm_engine::pasur;
use hokm_engine::shelem;

/// FNV-1a 64: the deal fingerprint, stable across platforms and versions.
const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

/// Which game's simulation to run. `hokm` is the default so the shipped command is unchanged.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Sim {
    Hokm,
    Shelem,
    Bidel,
    Pasur,
}

impl Sim {
    fn name(self) -> &'static str {
        match self {
            Sim::Hokm => "hokm",
            Sim::Shelem => "shelem",
            Sim::Bidel => "bidel",
            Sim::Pasur => "pasur",
        }
    }
}

struct Args {
    deals: u64,
    seed: u64,
    pairings: Vec<(Difficulty, Difficulty)>,
    game: Sim,
    /// When set, write the seeded replay here instead of printing a table.
    record: Option<String>,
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
            record: None,
        }
    }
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

/// A Bidel level's row (plan D6, AC-15): the level under test seated with three normal bots, rotated
/// through all four seats so the deal favours nobody. A Bidel table has no teams, so there is no
/// pairing to swap: the row is one level against the normals.
struct BidelRow {
    level: Difficulty,
    /// Hands the level played: `deals × 4` seats.
    hands: u64,
    /// Penalty points the level took, summed; the table prints the mean.
    penalties: u64,
    /// Twice the summed rank of the level's seats, lowest penalty first with ties sharing their
    /// positions' average: integers only, so the printed mean is exact to four places (AC-15).
    rank_twice: u64,
    /// Hands the level finished with strictly fewer penalties than all three normals.
    ahead: u64,
    illegal: u64,
    deal_hash: u64,
}

/// A Pasur pairing's row: one deal, scored, with the two levels swapped between the seats.
struct PasurRow {
    name: String,
    games: u64,
    /// Deal winners by level: `[first named, second named]`.
    wins: [u64; 2],
    /// Deals whose two scores were equal; a draw is not a win for either level.
    draws: u64,
    illegal: u64,
    deal_hash: u64,
}

fn main() {
    let args = parse(std::env::args().skip(1));
    if let Some(path) = &args.record {
        let replay = record(args.game, args.seed, args.deals);
        let text = replay_json(&replay);
        if let Some(parent) = std::path::Path::new(path).parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(path, text + "\n")
            .unwrap_or_else(|error| panic!("writing {path} failed: {error}"));
        eprintln!("wrote {path}: {} matches per level", args.deals);
        return;
    }
    match args.game {
        Sim::Hokm => {
            let rows: Vec<Row> = args
                .pairings
                .iter()
                .map(|&(first, second)| {
                    hokm::sim::play_pairing(args.seed, args.deals, first, second)
                })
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
        Sim::Bidel => {
            // One row per level; each is measured against three normal bots, so the ladder is read
            // down the column rather than across a pairing.
            let rows: Vec<BidelRow> = [Difficulty::Easy, Difficulty::Normal, Difficulty::Hard]
                .into_iter()
                .map(|level| play_bidel(args.seed, args.deals, level))
                .collect();
            println!("varagh bidel sim");
            println!("deals {}", args.deals);
            println!("seed {}", args.seed);
            print_bidel_table(&rows);
        }
        Sim::Pasur => {
            let rows: Vec<PasurRow> = args
                .pairings
                .iter()
                .map(|&(first, second)| play_pasur_pairing(args.seed, args.deals, first, second))
                .collect();
            println!("varagh pasur sim");
            println!("deals {}", args.deals);
            println!("seed {}", args.seed);
            print_pasur_table(&rows);
        }
    }
}

/// Plays one Shelem hand per deal: the auction, the exchange and the thirteen tricks, all bot.
fn play_shelem_hand(deal_seed: u64, levels: [Difficulty; 2]) -> ShelemOutcome {
    let mut state = shelem::GameState::new_match(Some(deal_seed), levels[0]);
    let mut outcome = ShelemOutcome::default();
    loop {
        let view = state.view(Seat::South);
        match view.phase {
            shelem::Phase::Auction | shelem::Phase::Discard | shelem::Phase::Playing => {
                let seat = view.current;
                let Some(turn) = state.bot_turn(levels[seat.team().index()]) else {
                    outcome.illegal += 1; // no decision offered on a seat that is on turn
                    return outcome;
                };
                let AnyAction::Shelem(action) = turn.action else {
                    panic!("a Shelem bot returns a Shelem action");
                };
                if state.act(state.seq(), action).is_err() {
                    outcome.illegal += 1;
                    return outcome;
                }
            }
            shelem::Phase::HandComplete | shelem::Phase::MatchComplete => break,
        }
    }

    let view = state.view(Seat::South);
    let Some(summary) = view.last_hand else {
        outcome.no_outcome = 1;
        return outcome;
    };
    let hand = &summary.shelem;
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
        row.deal_hash = hokm::sim::hash_deal(row.deal_hash, deal_seed);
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

// --- Bidel (plan D6, AC-15) ------------------------------------------------------------------

/// One level against three normal bots, over `deals` deals.
///
/// A four-seat table has no teams, so there is no pairing to mirror: the deal is played four times
/// with the level under test moved through every seat, which is the same "the cards favour nobody"
/// the Hokm and Shelem sims get from swapping the two sides (plan D6).
fn play_bidel(seed: u64, deals: u64, level: Difficulty) -> BidelRow {
    let mut row = BidelRow {
        level,
        hands: 0,
        penalties: 0,
        rank_twice: 0,
        ahead: 0,
        illegal: 0,
        deal_hash: FNV_OFFSET,
    };
    for index in 0..deals {
        let deal_seed = seed.wrapping_add(index);
        for seat in Seat::ALL {
            let mut levels = [Difficulty::Normal; SEATS];
            levels[seat as usize] = level;
            let (penalty, illegal) = play_bidel_hand(deal_seed, levels);
            row.hands += 1;
            row.illegal += illegal;
            row.penalties += u64::from(penalty[seat as usize]);
            row.rank_twice += u64::from(rank_twice(&penalty, seat));
            // Ahead is strict: a level tied with a normal has not beaten it.
            let best_normal = Seat::ALL
                .into_iter()
                .filter(|other| *other != seat)
                .map(|other| penalty[other as usize])
                .min()
                .unwrap_or(0);
            if penalty[seat as usize] < best_normal {
                row.ahead += 1;
            }
        }
        row.deal_hash = hash_bidel_deal(row.deal_hash, deal_seed);
    }
    row
}

/// Twice this seat's rank in the hand, lowest penalty first. Seats on equal penalties share the
/// average of the positions they occupy: two tied firsts are 1.5 (three), two tied seconds are 2.5
/// (five) — the midpoint of `first..first + tied - 1`, doubled so it stays an integer.
fn rank_twice(penalty: &[u16; SEATS], seat: Seat) -> u16 {
    let mine = penalty[seat as usize];
    let better = penalty.iter().filter(|points| **points < mine).count() as u16;
    let tied = penalty.iter().filter(|points| **points == mine).count() as u16;
    2 * better + 1 + tied
}

/// Plays one Bidel hand, every seat a bot, and returns the hand's four penalties plus how many
/// decisions the engine refused — a policy bug, so the count must stay 0 (AC-15).
fn play_bidel_hand(deal_seed: u64, levels: [Difficulty; SEATS]) -> ([u16; SEATS], u64) {
    // The match-level difficulty is a label only; each decision is passed its own seat's level.
    let mut state = bidel::GameState::new_match(Some(deal_seed), levels[0]);
    let mut illegal = 0;
    loop {
        let view = state.view(Seat::South);
        match view.phase {
            bidel::Phase::Passing | bidel::Phase::Playing => {
                let seat = view.current;
                let Some(turn) = state.bot_turn(levels[seat as usize]) else {
                    illegal += 1; // no decision offered on a seat that is on turn
                    break;
                };
                let AnyAction::Bidel(action) = turn.action else {
                    panic!("a Bidel bot returns a Bidel action");
                };
                if state.act(state.seq(), action).is_err() {
                    illegal += 1;
                    break;
                }
            }
            bidel::Phase::HandComplete | bidel::Phase::MatchComplete => break,
        }
    }
    let view = state.view(Seat::South);
    let penalty = view.last_hand.map_or([0; SEATS], |hand| hand.bidel.penalty);
    (penalty, illegal)
}

/// The deal fingerprint, hashed exactly as the other two games hash theirs: the shuffled deck for
/// the seed, which every level at the table sees.
fn hash_bidel_deal(hash: u64, deal_seed: u64) -> u64 {
    let mut hash = hash;
    for Card { rank, suit } in bidel::deal::deck_for(deal_seed, 1) {
        for byte in [rank as u8, suit as u8] {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(FNV_PRIME);
        }
    }
    hash
}

fn print_bidel_table(rows: &[BidelRow]) {
    println!();
    println!("level     hands  mean_penalty  mean_rank   ahead  ahead_rate  illegal  deal_hash");
    for row in rows {
        let per = |count: u64| {
            if row.hands == 0 {
                0.0
            } else {
                count as f64 / row.hands as f64
            }
        };
        println!(
            "{:<8} {:>6} {:>12.4} {:>10.4} {:>7} {:>11.4} {:>8}  0x{:016x}",
            label(row.level),
            row.hands,
            per(row.penalties),
            per(row.rank_twice) / 2.0,
            row.ahead,
            per(row.ahead),
            row.illegal,
            row.deal_hash,
        );
    }
}

// --- Pasur -----------------------------------------------------------------------------------

/// One Pasur deal with the two levels on opposite seats; the winner is the higher deal score,
/// `None` when level. Both seats play every card, so the call is the level's own policy at every
/// decision.
fn play_pasur_deal(deal_seed: u64, levels: [Difficulty; 2]) -> (Option<usize>, u64) {
    let mut state = pasur::GameState::new_match(Some(deal_seed), levels[0]);
    let mut illegal = 0;
    loop {
        let view = state.view(pasur::LOCAL);
        if matches!(
            view.phase,
            pasur::Phase::DealComplete | pasur::Phase::MatchComplete
        ) {
            break;
        }
        let seat = view.current;
        let level = levels[usize::from(seat) % pasur::SEATS];
        let Some(turn) = state.bot_turn(level) else {
            illegal += 1;
            break;
        };
        let AnyAction::Pasur(action) = turn.action else {
            panic!("a Pasur bot returns a Pasur action");
        };
        if state.act(state.seq(), action).is_err() {
            illegal += 1;
            break;
        }
    }
    let view = state.view(pasur::LOCAL);
    let winner = if view.scores[0] == view.scores[1] {
        None
    } else {
        Some(usize::from(view.scores[1] > view.scores[0]))
    };
    (winner, illegal)
}

fn play_pasur_pairing(seed: u64, deals: u64, first: Difficulty, second: Difficulty) -> PasurRow {
    let mut row = PasurRow {
        name: format!("{}:{}", label(first), label(second)),
        games: 0,
        wins: [0, 0],
        draws: 0,
        illegal: 0,
        deal_hash: FNV_OFFSET,
    };
    for index in 0..deals {
        let deal_seed = seed.wrapping_add(index);
        for levels in [[first, second], [second, first]] {
            let (winner, illegal) = play_pasur_deal(deal_seed, levels);
            row.games += 1;
            row.illegal += illegal;
            match winner {
                Some(seat) => row.wins[usize::from(levels[seat] == second)] += 1,
                None => row.draws += 1,
            }
        }
        row.deal_hash = hash_pasur_deal(row.deal_hash, deal_seed);
    }
    row
}

fn hash_pasur_deal(hash: u64, deal_seed: u64) -> u64 {
    let mut hash = hash;
    for Card { rank, suit } in pasur::deal::deck_for(deal_seed, 1) {
        for byte in [rank as u8, suit as u8] {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(FNV_PRIME);
        }
    }
    hash
}

fn print_pasur_table(rows: &[PasurRow]) {
    println!();
    println!(
        "pairing      games  wins_a  wins_b  draws  rate_a   a_lo    a_hi  rate_b   b_lo    b_hi           illegal  deal_hash"
    );
    for row in rows {
        let (a_lo, a_hi) = wilson(row.wins[0], row.games);
        let (b_lo, b_hi) = wilson(row.wins[1], row.games);
        println!(
            "{:<12} {:>6} {:>7} {:>7} {:>6} {:>7.4} {:>6.4} {:>6.4} {:>7.4} {:>6.4} {:>6.4} {:>8}               0x{:016x}",
            row.name,
            row.games,
            row.wins[0],
            row.wins[1],
            row.draws,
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

// --- AC-10 replay ---------------------------------------------------------------------------

/// JSON that puts one array element on its own line and keeps objects on one line: a changed card is
/// one changed line in a diff, and the file is a third of `to_string_pretty`'s size.
struct Lines;

impl serde_json::ser::Formatter for Lines {
    fn begin_array_value<W>(&mut self, writer: &mut W, first: bool) -> std::io::Result<()>
    where
        W: ?Sized + std::io::Write,
    {
        if first {
            Ok(())
        } else {
            writer.write_all(b",\n")
        }
    }
}

fn replay_json(replay: &Replay) -> String {
    let mut buffer = Vec::new();
    let mut serializer = serde_json::Serializer::with_formatter(&mut buffer, Lines);
    replay
        .serialize(&mut serializer)
        .unwrap_or_else(|error| panic!("serialising the replay failed: {error}"));
    String::from_utf8(buffer).unwrap_or_else(|error| panic!("the replay is not utf-8: {error}"))
}

/// One seeded match, reduced to what a replay must reproduce: who held what, the legal set at every
/// decision, the bot's move, each trick's winner, each hand's summary and the final view. Field
/// names and nesting are the recorder's business; these values are the gate.
#[derive(Serialize)]
struct Replay {
    game: &'static str,
    /// Match `i` uses `seed + i`, the same walk the pairings use.
    seed: u64,
    /// Full matches recorded per level.
    matches: u64,
    levels: Vec<LevelReplay>,
}

#[derive(Serialize)]
struct LevelReplay {
    level: Difficulty,
    matches: Vec<MatchReplay>,
}

#[derive(Serialize)]
struct MatchReplay {
    seed: u64,
    hands: Vec<HandReplay>,
    /// The final public view: the envelope with the game's state, turn and seq.
    final_view: View,
}

#[derive(Serialize)]
struct HandReplay {
    /// Every seat's hand at the deal, indexed by `Seat as usize`.
    deal: [Vec<Card>; SEATS],
    steps: Vec<StepReplay>,
    /// Each completed trick in play order, with its winner.
    tricks: Vec<CompletedTrick>,
    /// The game's own hand summary, serialised: the game owns its shape.
    summary: Option<serde_json::Value>,
}

#[derive(Serialize)]
struct StepReplay {
    seq: u32,
    /// The game's own phase, serialised.
    phase: serde_json::Value,
    /// The seat the engine put on turn: the action never carries its actor.
    seat: Seat,
    /// The cards the engine offered this seat; empty for a Shelem bid.
    legal: Vec<Card>,
    /// Pasur's full legal set, capture subsets included; empty in the trick games.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    legal_moves: Vec<pasur::LegalMove>,
    /// Shelem's ladder and pass ruling, empty/`None` in the other games.
    legal_bids: Vec<u16>,
    may_pass: Option<bool>,
    hand_counts: [u8; 4],
    action: AnyAction,
}

/// The three states behind one interface, so the record loop is written once (the test's replay loop
/// mirrors it). Only `act` differs per game; the rest is already a method on each state.
enum Any {
    Hokm(GameState),
    Shelem(shelem::GameState),
    Bidel(bidel::GameState),
    Pasur(pasur::GameState),
}

impl Any {
    fn start(game: Sim, seed: u64, level: Difficulty) -> Self {
        match game {
            Sim::Hokm => Self::Hokm(GameState::new_match(Some(seed), level)),
            Sim::Shelem => Self::Shelem(shelem::GameState::new_match(Some(seed), level)),
            Sim::Bidel => Self::Bidel(bidel::GameState::new_match(Some(seed), level)),
            Sim::Pasur => Self::Pasur(pasur::GameState::new_match(Some(seed), level)),
        }
    }

    fn state(&self, seat: Seat) -> AnyState {
        match self {
            Self::Hokm(state) => AnyState::Hokm(state.view(seat)),
            Self::Shelem(state) => AnyState::Shelem(state.view(seat)),
            Self::Bidel(state) => AnyState::Bidel(state.view(seat)),
            Self::Pasur(state) => AnyState::Pasur(state.view(pasur_seat_index(seat))),
        }
    }

    fn seq(&self) -> u32 {
        match self {
            Self::Hokm(state) => state.seq(),
            Self::Shelem(state) => state.seq(),
            Self::Bidel(state) => state.seq(),
            Self::Pasur(state) => state.seq(),
        }
    }

    fn difficulty(&self) -> Difficulty {
        match self {
            Self::Hokm(state) => state.difficulty(),
            Self::Shelem(state) => state.difficulty(),
            Self::Bidel(state) => state.difficulty(),
            Self::Pasur(state) => state.difficulty(),
        }
    }

    fn turn(&self) -> Turn {
        match self {
            Self::Hokm(state) => state.turn(),
            Self::Shelem(state) => state.turn(),
            Self::Bidel(state) => state.turn(),
            Self::Pasur(state) => state.turn(),
        }
    }

    fn view(&self) -> View {
        View {
            seq: self.seq(),
            turn: self.turn(),
            difficulty: self.difficulty(),
            state: self.state(Seat::South),
        }
    }

    fn act(&mut self, seq: u32, action: AnyAction) -> Result<(), EngineError> {
        match (self, action) {
            (Self::Hokm(state), AnyAction::Hokm(action)) => state.act(seq, action),
            (Self::Shelem(state), AnyAction::Shelem(action)) => state.act(seq, action),
            (Self::Bidel(state), AnyAction::Bidel(action)) => state.act(seq, action),
            (Self::Pasur(state), AnyAction::Pasur(action)) => state.act(seq, action),
            _ => Err(EngineError::WrongPhase),
        }
    }

    fn bot(&self, level: Difficulty) -> Option<BotTurn> {
        match self {
            Self::Hokm(state) => state.bot_turn(level),
            Self::Shelem(state) => state.bot_turn(level),
            Self::Bidel(state) => state.bot_turn(level),
            Self::Pasur(state) => state.bot_turn(level),
        }
    }
}

fn json<T: Serialize>(value: &T) -> serde_json::Value {
    serde_json::to_value(value).unwrap_or_else(|error| panic!("serialising failed: {error}"))
}

/// Pasur's two seats share the record's four-seat shape: seat 0 is South, seat 1 is North.
fn pasur_seat_index(seat: Seat) -> u8 {
    if seat == Seat::North {
        1
    } else {
        0
    }
}

fn pasur_seat(seat: u8) -> Seat {
    if seat == 0 {
        Seat::South
    } else {
        Seat::North
    }
}

fn your_hand(state: &AnyState) -> &[Card] {
    match state {
        AnyState::Hokm(view) => &view.your_hand,
        AnyState::Shelem(view) => &view.your_hand,
        AnyState::Bidel(view) => &view.your_hand,
        AnyState::Pasur(view) => &view.your_hand,
    }
}

fn current(state: &AnyState) -> Seat {
    match state {
        AnyState::Hokm(view) => view.current,
        AnyState::Shelem(view) => view.current,
        AnyState::Bidel(view) => view.current,
        AnyState::Pasur(view) => pasur_seat(view.current),
    }
}

fn legal(state: &AnyState) -> Vec<Card> {
    match state {
        AnyState::Hokm(view) => view.legal.clone(),
        AnyState::Shelem(view) => view.legal.clone(),
        AnyState::Bidel(view) => view.legal.clone(),
        AnyState::Pasur(view) => {
            let mut cards: Vec<Card> = Vec::new();
            for legal in &view.legal {
                if !cards.contains(&legal.card) {
                    cards.push(legal.card);
                }
            }
            cards
        }
    }
}

fn legal_moves(state: &AnyState) -> Vec<pasur::LegalMove> {
    match state {
        AnyState::Pasur(view) => view.legal.clone(),
        _ => Vec::new(),
    }
}

fn hand_counts(state: &AnyState) -> [u8; 4] {
    match state {
        AnyState::Hokm(view) => view.hand_counts,
        AnyState::Shelem(view) => view.hand_counts,
        AnyState::Bidel(view) => view.hand_counts,
        AnyState::Pasur(view) => [view.hand_counts[0], 0, view.hand_counts[1], 0],
    }
}

fn phase_json(state: &AnyState) -> serde_json::Value {
    match state {
        AnyState::Hokm(view) => json(&view.phase),
        AnyState::Shelem(view) => json(&view.phase),
        AnyState::Bidel(view) => json(&view.phase),
        AnyState::Pasur(view) => json(&view.phase),
    }
}

fn last_hand_json(state: &AnyState) -> Option<serde_json::Value> {
    match state {
        AnyState::Hokm(view) => view.last_hand.as_ref().map(json),
        AnyState::Shelem(view) => view.last_hand.as_ref().map(json),
        AnyState::Bidel(view) => view.last_hand.as_ref().map(json),
        AnyState::Pasur(view) => view.last_deal.as_ref().map(json),
    }
}

fn last_trick_of(state: &AnyState) -> Option<&CompletedTrick> {
    match state {
        AnyState::Hokm(view) => view.last_trick.as_ref(),
        AnyState::Shelem(view) => view.last_trick.as_ref(),
        AnyState::Bidel(view) => view.last_trick.as_ref(),
        AnyState::Pasur(_) => None,
    }
}

fn is_hand_over(state: &AnyState) -> bool {
    match state {
        AnyState::Hokm(view) => matches!(
            view.phase,
            hokm::Phase::HandComplete | hokm::Phase::MatchComplete
        ),
        AnyState::Shelem(view) => matches!(
            view.phase,
            shelem::Phase::HandComplete | shelem::Phase::MatchComplete
        ),
        AnyState::Bidel(view) => matches!(
            view.phase,
            bidel::Phase::HandComplete | bidel::Phase::MatchComplete
        ),
        AnyState::Pasur(view) => matches!(
            view.phase,
            pasur::Phase::DealComplete | pasur::Phase::MatchComplete
        ),
    }
}

fn is_match_over(state: &AnyState) -> bool {
    match state {
        AnyState::Hokm(view) => view.phase == hokm::Phase::MatchComplete,
        AnyState::Shelem(view) => view.phase == shelem::Phase::MatchComplete,
        AnyState::Bidel(view) => view.phase == bidel::Phase::MatchComplete,
        AnyState::Pasur(view) => view.phase == pasur::Phase::MatchComplete,
    }
}

fn step_of(state: &AnyState, seq: u32, seat: Seat, action: AnyAction) -> StepReplay {
    let (legal_bids, may_pass) = match state {
        AnyState::Shelem(view) => (view.auction.legal_bids.clone(), Some(view.auction.may_pass)),
        _ => (Vec::new(), None),
    };
    StepReplay {
        seq,
        phase: phase_json(state),
        seat,
        legal: legal(state),
        legal_moves: legal_moves(state),
        legal_bids,
        may_pass,
        hand_counts: hand_counts(state),
        action,
    }
}

fn begin_next(game: Sim) -> AnyAction {
    match game {
        Sim::Hokm => AnyAction::Hokm(hokm::Action::BeginNextHand),
        Sim::Shelem => AnyAction::Shelem(shelem::Action::BeginNextHand),
        Sim::Bidel => AnyAction::Bidel(bidel::Action::BeginNextHand),
        Sim::Pasur => AnyAction::Pasur(pasur::Action::BeginNextDeal),
    }
}

/// Every seat's hand as its own view reports it: the whole deal for Bidel, the first five for Hokm
/// (the rest arrive with the trump call) and twelve plus the hidden widow for Shelem.
fn deal_of(state: &Any) -> [Vec<Card>; SEATS] {
    match state {
        Any::Pasur(state) => {
            let mut seats: [Vec<Card>; SEATS] = std::array::from_fn(|_| Vec::new());
            seats[Seat::South as usize] = state.view(0).your_hand;
            seats[Seat::North as usize] = state.view(1).your_hand;
            seats
        }
        _ => std::array::from_fn(|index| your_hand(&state.state(Seat::ALL[index])).to_vec()),
    }
}

fn record(game: Sim, seed: u64, matches: u64) -> Replay {
    let levels = [Difficulty::Easy, Difficulty::Normal, Difficulty::Hard]
        .into_iter()
        .map(|level| LevelReplay {
            level,
            matches: (0..matches)
                .map(|index| record_match(game, seed.wrapping_add(index), level))
                .collect(),
        })
        .collect();
    Replay {
        game: game.name(),
        seed,
        matches,
        levels,
    }
}

fn record_match(game: Sim, seed: u64, level: Difficulty) -> MatchReplay {
    let mut state = Any::start(game, seed, level);
    let mut hands = Vec::new();
    loop {
        let mut hand = HandReplay {
            deal: deal_of(&state),
            steps: Vec::new(),
            tricks: Vec::new(),
            summary: None,
        };
        let mut last_trick: Option<CompletedTrick> = None;
        let match_over;
        loop {
            let south = state.state(Seat::South);
            if is_hand_over(&south) {
                hand.summary = last_hand_json(&south);
                match_over = is_match_over(&south);
                break;
            }
            let seat = current(&south);
            let seen = state.state(seat);
            let turn = state.bot(level).unwrap_or_else(|| {
                panic!("{} offered no move at seq {}", game.name(), state.seq())
            });
            hand.steps
                .push(step_of(&seen, state.seq(), seat, turn.action.clone()));
            state
                .act(state.seq(), turn.action)
                .unwrap_or_else(|error| panic!("{} refused a bot move: {error:?}", game.name()));
            // `last_trick` is Some from the first completed trick on, so a new one is a new value.
            let after = state.state(Seat::South);
            if let Some(done) = last_trick_of(&after) {
                if last_trick.as_ref() != Some(done) {
                    hand.tricks.push(done.clone());
                    last_trick = Some(done.clone());
                }
            }
        }
        hands.push(hand);
        if match_over {
            break;
        }
        state
            .act(state.seq(), begin_next(game))
            .unwrap_or_else(|error| panic!("{} refused the next hand: {error:?}", game.name()));
    }
    MatchReplay {
        seed,
        hands,
        final_view: state.view(),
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
            "--record" => {
                args.record = Some(
                    raw.next()
                        .unwrap_or_else(|| fail("expected a path after --record")),
                )
            }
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
        Some("bidel") => Sim::Bidel,
        Some("pasur") => Sim::Pasur,
        _ => fail("expected hokm, shelem, bidel or pasur after --game"),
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
        "usage: sim [--game hokm|shelem|bidel|pasur] [--deals N] [--seed S] \
         [--pairings easy:normal,normal:hard,easy:hard] [--record PATH]"
    );
    eprintln!("--record writes N full matches per level as JSON instead of the table");
    std::process::exit(2)
}

#[cfg(test)]
mod tests {
    use super::rank_twice;
    use hokm_engine::core::seat::Seat;

    /// Ties share the average of the positions they occupy: 1.5 for two tied firsts, 2.5 for two
    /// tied seconds, 3.0 for three tied for second, and whole positions when nothing is tied.
    #[test]
    fn rank_twice_averages_tied_positions() {
        let hand = |penalty: [u16; 4], seat: Seat| rank_twice(&penalty, seat);
        assert_eq!(hand([1, 2, 3, 4], Seat::South), 2, "first of four is 1.0");
        assert_eq!(hand([1, 2, 3, 4], Seat::West), 8, "last of four is 4.0");
        assert_eq!(
            hand([1, 1, 2, 3], Seat::South),
            3,
            "two tied firsts are 1.5"
        );
        assert_eq!(hand([1, 1, 2, 3], Seat::East), 3, "and both of them are");
        assert_eq!(
            hand([1, 5, 5, 9], Seat::East),
            5,
            "two tied seconds are 2.5"
        );
        assert_eq!(
            hand([1, 5, 5, 5], Seat::North),
            6,
            "three tied for second are 3.0"
        );
        assert_eq!(hand([7, 7, 7, 7], Seat::North), 5, "four tied are 2.5 each");
    }
}
