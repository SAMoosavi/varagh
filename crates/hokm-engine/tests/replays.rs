//! AC-10: behaviour, not bytes. `contract/replays/<game>.json` is what `sim --record --game <id>`
//! wrote before the restructure; this replays it through today's engine and asserts every value a
//! rule or bot change would move — the deal, the legal set at each decision, each bot move, each
//! trick winner, each hand's summary and the match's final view.
//!
//! Regenerating a replay is a deliberate commit: `cargo run --release --bin sim -- --game <id>
//! --deals 1 --seed 42 --record contract/replays/<id>.json`. If this test fails after a change, the
//! change moved behaviour; the replay is the evidence, not an obstacle.

use std::fs;
use std::path::PathBuf;

use serde::Deserialize;

use hokm_engine::api::{
    Action, BotTurn, CompletedTrick, Difficulty, EngineError, HandSummary, MatchView, Phase,
};
use hokm_engine::core::card::Card;
use hokm_engine::core::seat::{Seat, SEATS};
use hokm_engine::{bidel, hokm, shelem};

/// A recorded file. The shapes mirror `bin/sim.rs`'s writer field for field; nothing here reads a
/// byte offset, so the recorder may rename or nest as long as these values stay.
#[derive(Deserialize)]
struct Replay {
    game: String,
    seed: u64,
    matches: u64,
    levels: Vec<LevelReplay>,
}

#[derive(Deserialize)]
struct LevelReplay {
    level: Difficulty,
    matches: Vec<MatchReplay>,
}

#[derive(Deserialize)]
struct MatchReplay {
    seed: u64,
    hands: Vec<HandReplay>,
    final_view: MatchView,
}

#[derive(Deserialize)]
struct HandReplay {
    /// Every seat's hand at the deal, indexed by `Seat as usize`.
    deal: [Vec<Card>; SEATS],
    steps: Vec<StepReplay>,
    tricks: Vec<CompletedTrick>,
    summary: Option<HandSummary>,
}

#[derive(Deserialize)]
struct StepReplay {
    seq: u32,
    phase: Phase,
    seat: Seat,
    legal: Vec<Card>,
    legal_bids: Vec<u16>,
    may_pass: Option<bool>,
    hand_counts: [u8; 4],
    action: Action,
}

/// The three live states behind one interface, so the loop below is written once (it mirrors the
/// recorder's `Any`): only the decision path differs per game.
enum Any {
    Hokm(hokm::GameState),
    Shelem(shelem::GameState),
    Bidel(bidel::GameState),
}

impl Any {
    fn start(game: &str, seed: u64, level: Difficulty) -> Self {
        match game {
            "hokm" => Self::Hokm(hokm::GameState::new_match(Some(seed), level)),
            "shelem" => Self::Shelem(shelem::GameState::new_match(Some(seed), level)),
            "bidel" => Self::Bidel(bidel::GameState::new_match(Some(seed), level)),
            other => panic!("no replay for game {other}"),
        }
    }

    fn view(&self, seat: Seat) -> MatchView {
        match self {
            Self::Hokm(state) => state.view(seat),
            Self::Shelem(state) => state.view(seat),
            Self::Bidel(state) => state.view(seat),
        }
    }

    fn act(&mut self, seq: u32, action: Action) -> Result<(), EngineError> {
        match self {
            Self::Hokm(state) => {
                hokm::Action::try_from(action).and_then(|action| state.act(seq, action))
            }
            Self::Shelem(state) => {
                shelem::Action::try_from(action).and_then(|action| state.act(seq, action))
            }
            Self::Bidel(state) => {
                bidel::Action::try_from(action).and_then(|action| state.act(seq, action))
            }
        }
    }

    fn bot(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        match self {
            Self::Hokm(state) => state.bot_turn(seat, level),
            Self::Shelem(state) => state.bot_turn(seat, level),
            Self::Bidel(state) => state.bot_turn(seat, level),
        }
    }
}

#[test]
fn hokm_replays_identically() {
    replay("hokm");
}

#[test]
fn shelem_replays_identically() {
    replay("shelem");
}

#[test]
fn bidel_replays_identically() {
    replay("bidel");
}

fn replay(game: &str) {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../contract/replays")
        .join(format!("{game}.json"));
    let text = fs::read_to_string(&path).unwrap_or_else(|error| {
        panic!(
            "reading {} failed: {error}; record it with `cargo run --release --bin sim -- \
             --game {game} --deals 1 --seed 42 --record contract/replays/{game}.json`",
            path.display()
        )
    });
    let recorded: Replay =
        serde_json::from_str(&text).unwrap_or_else(|error| panic!("{}: {error}", path.display()));

    assert_eq!(recorded.game, game);
    assert_eq!(
        recorded.levels.len(),
        3,
        "every level is recorded, so a bot change at any level is caught"
    );
    for level in &recorded.levels {
        assert_eq!(
            level.matches.len() as u64,
            recorded.matches,
            "{}: {} matches recorded per level",
            game,
            recorded.matches
        );
        for (index, matched) in level.matches.iter().enumerate() {
            assert_eq!(
                matched.seed,
                recorded.seed.wrapping_add(index as u64),
                "match seeds walk from the recorded seed"
            );
            play(game, matched, level.level);
        }
    }
}

fn play(game: &str, matched: &MatchReplay, level: Difficulty) {
    let mut state = Any::start(game, matched.seed, level);
    for (position, hand) in matched.hands.iter().enumerate() {
        let hand_no = position + 1;
        let deal: [Vec<Card>; SEATS] =
            std::array::from_fn(|index| state.view(Seat::ALL[index]).your_hand);
        assert_eq!(deal, hand.deal, "{game} {level:?} hand {hand_no}: the deal");

        let mut tricks = Vec::new();
        let mut last_trick: Option<CompletedTrick> = None;
        for step in &hand.steps {
            let seen = state.view(step.seat);
            let at = format!("{game} {level:?} hand {hand_no} seq {}", step.seq);
            assert_eq!(seen.seq, step.seq, "{at}: sequence number");
            assert_eq!(seen.phase, step.phase, "{at}: phase");
            assert_eq!(seen.current, step.seat, "{at}: the seat on turn");
            assert_eq!(seen.legal, step.legal, "{at}: the legal set");
            assert_eq!(seen.hand_counts, step.hand_counts, "{at}: hand counts");
            if let Some(auction) = &seen.auction {
                assert_eq!(auction.legal_bids, step.legal_bids, "{at}: the bid ladder");
                assert_eq!(Some(auction.may_pass), step.may_pass, "{at}: may pass");
            }
            assert_eq!(
                state.bot(step.seat, level).map(|turn| turn.action),
                Some(step.action),
                "{at}: the bot's choice"
            );
            state
                .act(step.seq, step.action)
                .unwrap_or_else(|error| panic!("{at}: the engine refused: {error:?}"));

            // `last_trick` is Some from the first completed trick on, so a new value is a new trick.
            let after = state.view(Seat::South);
            if let Some(done) = after.last_trick {
                if last_trick.as_ref() != Some(&done) {
                    tricks.push(done.clone());
                    last_trick = Some(done);
                }
            }
        }
        assert_eq!(
            tricks, hand.tricks,
            "{game} {level:?} hand {hand_no}: trick winners"
        );

        let after = state.view(Seat::South);
        assert_eq!(
            after.last_hand, hand.summary,
            "{game} {level:?} hand {hand_no}: the hand's summary"
        );
        assert!(
            matches!(after.phase, Phase::HandComplete | Phase::MatchComplete),
            "{game} {level:?} hand {hand_no}: the hand is over, got {:?}",
            after.phase
        );
        if after.phase == Phase::MatchComplete {
            assert_eq!(
                position + 1,
                matched.hands.len(),
                "{game} {level:?}: no hand is recorded after the match ends"
            );
        } else {
            state
                .act(after.seq, Action::BeginNextHand)
                .unwrap_or_else(|error| {
                    panic!("{game} {level:?} hand {hand_no}: next hand refused: {error:?}")
                });
        }
    }
    assert_eq!(
        state.view(Seat::South),
        matched.final_view,
        "{game} {level:?} seed {}: the final view — scores, winner and last summary",
        matched.seed
    );
}
