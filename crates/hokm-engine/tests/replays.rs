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
use serde::Serialize;

use hokm_engine::api::{BotTurn, Difficulty, EngineError, Turn, View};
use hokm_engine::core::card::Card;
use hokm_engine::core::seat::{Seat, SEATS};
use hokm_engine::core::trick::CompletedTrick;
use hokm_engine::games::{AnyAction, AnyState};
use hokm_engine::{bidel, hokm, pasur, shelem};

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
    final_view: View,
}

#[derive(Deserialize)]
struct HandReplay {
    /// Every seat's hand at the deal, indexed by `Seat as usize`.
    deal: [Vec<Card>; SEATS],
    steps: Vec<StepReplay>,
    tricks: Vec<CompletedTrick>,
    /// The game's own hand summary, serialised.
    summary: Option<serde_json::Value>,
}

#[derive(Deserialize)]
struct StepReplay {
    seq: u32,
    /// The game's own phase, serialised.
    phase: serde_json::Value,
    seat: Seat,
    legal: Vec<Card>,
    /// Pasur's full legal set, capture subsets included; absent in the older recordings.
    #[serde(default)]
    legal_moves: Vec<pasur::LegalMove>,
    legal_bids: Vec<u16>,
    may_pass: Option<bool>,
    hand_counts: [u8; 4],
    action: AnyAction,
}

/// The three live states behind one interface, so the loop below is written once (it mirrors the
/// recorder's `Any`): only the decision path differs per game.
enum Any {
    Hokm(hokm::GameState),
    Shelem(shelem::GameState),
    Bidel(bidel::GameState),
    Pasur(pasur::GameState),
}

impl Any {
    fn start(game: &str, seed: u64, level: Difficulty) -> Self {
        match game {
            "hokm" => Self::Hokm(hokm::GameState::new_match(Some(seed), level)),
            "shelem" => Self::Shelem(shelem::GameState::new_match(Some(seed), level)),
            "bidel" => Self::Bidel(bidel::GameState::new_match(Some(seed), level)),
            "pasur" => Self::Pasur(pasur::GameState::new_match(Some(seed), level)),
            other => panic!("no replay for game {other}"),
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

fn recorded_deal(state: &Any) -> [Vec<Card>; SEATS] {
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

fn begin_next(game: &str) -> AnyAction {
    match game {
        "hokm" => AnyAction::Hokm(hokm::Action::BeginNextHand),
        "shelem" => AnyAction::Shelem(shelem::Action::BeginNextHand),
        "bidel" => AnyAction::Bidel(bidel::Action::BeginNextHand),
        "pasur" => AnyAction::Pasur(pasur::Action::BeginNextDeal),
        other => panic!("no replay for game {other}"),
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

#[test]
fn pasur_replays_identically() {
    replay("pasur");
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
        let deal = recorded_deal(&state);
        assert_eq!(deal, hand.deal, "{game} {level:?} hand {hand_no}: the deal");

        let mut tricks = Vec::new();
        let mut last_trick: Option<CompletedTrick> = None;
        for step in &hand.steps {
            let seen = state.state(step.seat);
            let at = format!("{game} {level:?} hand {hand_no} seq {}", step.seq);
            assert_eq!(state.seq(), step.seq, "{at}: sequence number");
            assert_eq!(phase_json(&seen), step.phase, "{at}: phase");
            assert_eq!(current(&seen), step.seat, "{at}: the seat on turn");
            assert_eq!(legal(&seen), step.legal, "{at}: the legal set");
            assert_eq!(hand_counts(&seen), step.hand_counts, "{at}: hand counts");
            assert_eq!(
                legal_moves(&seen),
                step.legal_moves,
                "{at}: the full legal move set"
            );
            if let AnyState::Shelem(view) = &seen {
                assert_eq!(
                    view.auction.legal_bids, step.legal_bids,
                    "{at}: the bid ladder"
                );
                assert_eq!(Some(view.auction.may_pass), step.may_pass, "{at}: may pass");
            }
            assert_eq!(
                state.bot(level).map(|turn| turn.action.clone()),
                Some(step.action.clone()),
                "{at}: the bot's choice"
            );
            state
                .act(step.seq, step.action.clone())
                .unwrap_or_else(|error| panic!("{at}: the engine refused: {error:?}"));

            // `last_trick` is Some from the first completed trick on, so a new value is a new trick.
            let after = state.state(Seat::South);
            if let Some(done) = last_trick_of(&after) {
                if last_trick.as_ref() != Some(done) {
                    tricks.push(done.clone());
                    last_trick = Some(done.clone());
                }
            }
        }
        assert_eq!(
            tricks, hand.tricks,
            "{game} {level:?} hand {hand_no}: trick winners"
        );

        let after = state.state(Seat::South);
        assert_eq!(
            last_hand_json(&after),
            hand.summary,
            "{game} {level:?} hand {hand_no}: the hand's summary"
        );
        assert!(
            is_hand_over(&after),
            "{game} {level:?} hand {hand_no}: the hand is over"
        );
        if is_match_over(&after) {
            assert_eq!(
                position + 1,
                matched.hands.len(),
                "{game} {level:?}: no hand is recorded after the match ends"
            );
        } else {
            let seq = state.seq();
            state.act(seq, begin_next(game)).unwrap_or_else(|error| {
                panic!("{game} {level:?} hand {hand_no}: next hand refused: {error:?}")
            });
        }
    }
    assert_eq!(
        state.view(),
        matched.final_view,
        "{game} {level:?} seed {}: the final view — scores, winner and last summary",
        matched.seed
    );
}
