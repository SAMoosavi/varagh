//! The game registry: the one file that dispatches on which game is running (plan I1, T1).

use serde::{Deserialize, Serialize};

use crate::api::{Action, BotTurn, Difficulty, EngineError, Game, MatchView, Seat, Turn};
use crate::bidel;
use crate::hokm::{self, GameState};
use crate::shelem;

/// The games the engine can hold (plan D1, D2). Each state machine lives in its own module; this
/// enum is the one dispatch point, so the command surface, the view and the fixture stay one.
#[derive(Debug)]
pub enum AnyGame {
    Hokm(GameState),
    Shelem(shelem::GameState),
    Bidel(bidel::GameState),
}

/// One per-game payload, internally tagged by the registry id (plan D1, T3).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "game", rename_all = "lowercase")]
pub enum AnyState {
    Hokm(hokm::View),
    Shelem(shelem::View),
    Bidel(bidel::View),
}

/// One action tagged by the game that owns it (plan D1, D2, T3): adjacent-tagged so each game's
/// own action keeps its `type` tag. T4a–T6a replace the shared wire `Action` payload with the
/// game's own action type; the tag already refuses a move aimed at another game.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "game", content = "action", rename_all = "lowercase")]
pub enum AnyAction {
    Hokm(hokm::Action),
    Shelem(shelem::Action),
    Bidel(bidel::Action),
}

impl AnyAction {
    /// T3 keeps the flat wire `Action`; the engine tags it with the live game before dispatch
    /// (T7 makes the wire itself carry `AnyAction`). A flat action that is not the live game's is
    /// refused here as `WrongPhase`, exactly as the game would refuse it.
    pub fn in_game(game: Game, action: Action) -> Result<Self, EngineError> {
        match game {
            Game::Hokm => hokm::Action::try_from(action).map(Self::Hokm),
            Game::Shelem => shelem::Action::try_from(action).map(Self::Shelem),
            Game::Bidel => bidel::Action::try_from(action).map(Self::Bidel),
        }
    }
}

impl AnyGame {
    pub fn new(game: Game, seed: Option<u64>, difficulty: Difficulty) -> Self {
        match game {
            Game::Hokm => Self::Hokm(GameState::new_match(seed, difficulty)),
            Game::Shelem => Self::Shelem(shelem::GameState::new_match(seed, difficulty)),
            Game::Bidel => Self::Bidel(bidel::GameState::new_match(seed, difficulty)),
        }
    }

    pub fn game(&self) -> Game {
        match self {
            Self::Hokm(_) => Game::Hokm,
            Self::Shelem(_) => Game::Shelem,
            Self::Bidel(_) => Game::Bidel,
        }
    }

    pub fn view(&self, seat: Seat) -> MatchView {
        match self {
            Self::Hokm(state) => state.legacy_view(seat),
            Self::Shelem(state) => state.legacy_view(seat),
            Self::Bidel(state) => state.legacy_view(seat),
        }
    }

    /// The per-game payload for one seat (plan D1, T3): the envelope's `state` field.
    pub fn state(&self, seat: Seat) -> AnyState {
        match self {
            Self::Hokm(state) => AnyState::Hokm(state.payload(seat)),
            Self::Shelem(state) => AnyState::Shelem(state.payload(seat)),
            Self::Bidel(state) => AnyState::Bidel(state.payload(seat)),
        }
    }

    /// Who owes the next decision, derived by the live game (plan D1, T3).
    pub fn turn(&self) -> Turn {
        match self {
            Self::Hokm(state) => state.turn(),
            Self::Shelem(state) => state.turn(),
            Self::Bidel(state) => state.turn(),
        }
    }

    pub fn act(&mut self, seq: u32, action: AnyAction) -> Result<(), EngineError> {
        match (self, action) {
            (Self::Hokm(state), AnyAction::Hokm(action)) => state.act(seq, action),
            (Self::Shelem(state), AnyAction::Shelem(action)) => state.act(seq, action),
            (Self::Bidel(state), AnyAction::Bidel(action)) => state.act(seq, action),
            // Another game's action is not legal in this phase (plan D2, D-note 2).
            _ => Err(EngineError::WrongPhase),
        }
    }

    /// One bot decision for the seat on turn. Hokm answers from the Hokm state; Shelem answers a
    /// bid or a pass, a discard and a card from its own state (T10); Bidel answers its pass and its
    /// card through its own levels (T7). Polling stays the same pure, idempotent read in every game.
    pub fn bot_turn(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        match self {
            Self::Hokm(state) => state.bot_turn(seat, level),
            Self::Shelem(state) => state.bot_turn(seat, level),
            Self::Bidel(state) => state.bot_turn(seat, level),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::Phase;
    use crate::core::card::Suit;

    #[test]
    fn every_game_starts_at_seq_zero_in_its_own_view() {
        let games = [Game::Hokm, Game::Shelem, Game::Bidel];
        for game in games {
            let state = AnyGame::new(game, Some(7), Difficulty::Normal);
            assert_eq!(state.game(), game);
            let view = state.view(Seat::South);
            assert_eq!(view.game, game);
            assert_eq!(view.seq, 0);
        }
        assert_eq!(games.len(), 3);
    }

    #[test]
    fn anystate_flattens_each_games_payload_under_its_id() {
        for (game, id) in [
            (Game::Hokm, "hokm"),
            (Game::Shelem, "shelem"),
            (Game::Bidel, "bidel"),
        ] {
            let state = AnyGame::new(game, Some(7), Difficulty::Normal);
            let any = state.state(Seat::South);
            let json = serde_json::to_value(&any).expect("AnyState serialises");
            let object = json.as_object().expect("a JSON object");
            assert_eq!(
                object.get("game").and_then(|value| value.as_str()),
                Some(id),
                "{id}: the registry id tags the union"
            );
            assert!(
                object.contains_key("phase") && object.contains_key("hand_no"),
                "{id}: payload fields sit beside the tag: {object:?}"
            );
            assert!(
                !object.contains_key("state") && !object.contains_key("content"),
                "{id}: the payload is flattened, not wrapped: {object:?}"
            );
            let round_trip: AnyState = serde_json::from_value(json).expect("round-trips");
            assert_eq!(round_trip, any);
        }
    }

    fn current_seat(state: &AnyGame) -> Seat {
        state.view(Seat::South).current
    }

    /// Plays with the bot policies until the phase asks nobody — a hand or the match is over.
    fn play_to_idle(state: &mut AnyGame) -> u32 {
        let mut steps = 0;
        while state.turn() != Turn::Idle {
            let seat = current_seat(state);
            let action = state
                .bot_turn(seat, Difficulty::Normal)
                .expect("the seat on turn owes a decision")
                .action;
            let seq = state.view(Seat::South).seq;
            let game = state.game();
            let action = AnyAction::in_game(game, action).expect("the live game's action");
            state.act(seq, action).expect("a legal action");
            steps += 1;
            assert!(steps < 1_000, "the hand ends");
        }
        steps
    }

    #[test]
    fn turn_follows_the_seat_on_turn_and_idles_when_nobody_owes_a_decision() {
        for (game, local) in [
            (Game::Hokm, crate::hokm::LOCAL),
            (Game::Shelem, crate::shelem::LOCAL),
        ] {
            let mut seen_human = false;
            let mut seen_bot = false;
            for seed in 0..32 {
                let state = AnyGame::new(game, Some(seed), Difficulty::Normal);
                let current = current_seat(&state);
                match state.turn() {
                    Turn::Human => {
                        assert_eq!(current, local, "{game:?} seed {seed}");
                        seen_human = true;
                    }
                    Turn::Bot => {
                        assert_ne!(current, local, "{game:?} seed {seed}");
                        seen_bot = true;
                    }
                    Turn::Idle => panic!("{game:?} seed {seed}: a deal is a decision"),
                }
            }
            assert!(
                seen_human && seen_bot,
                "{game:?}: both the human and a bot appear across seeds"
            );
        }

        // Bidel opens on the human's pass, then hands the turn to the next seat's bot.
        let mut bidel = AnyGame::new(Game::Bidel, Some(7), Difficulty::Normal);
        assert_eq!(bidel.turn(), Turn::Human);
        assert_eq!(current_seat(&bidel), crate::bidel::LOCAL);
        let seat = current_seat(&bidel);
        let action = bidel
            .bot_turn(seat, Difficulty::Normal)
            .expect("the pass")
            .action;
        let seq = bidel.view(Seat::South).seq;
        let action = AnyAction::in_game(Game::Bidel, action).expect("a Bidel pass");
        bidel.act(seq, action).expect("a legal pass");
        assert_eq!(bidel.turn(), Turn::Bot);

        for game in [Game::Hokm, Game::Shelem, Game::Bidel] {
            let mut hand = AnyGame::new(game, Some(7), Difficulty::Normal);
            play_to_idle(&mut hand);
            assert_eq!(
                hand.view(Seat::South).phase,
                Phase::HandComplete,
                "{game:?}: one hand under the match target ends the hand"
            );
            assert_eq!(
                hand.turn(),
                Turn::Idle,
                "{game:?}: nobody owes a decision at HandComplete"
            );

            let mut matched = match game {
                Game::Hokm => AnyGame::Hokm(crate::hokm::GameState::with_target(
                    Some(7),
                    Difficulty::Normal,
                    1,
                )),
                Game::Shelem => AnyGame::Shelem(crate::shelem::GameState::with_target(
                    Some(7),
                    Difficulty::Normal,
                    1,
                )),
                Game::Bidel => AnyGame::new(Game::Bidel, Some(7), Difficulty::Normal),
            };
            let mut hands = 0;
            loop {
                hands += 1;
                assert!(hands < 40, "{game:?}: the match target is reached");
                play_to_idle(&mut matched);
                let view = matched.view(Seat::South);
                if view.phase == Phase::MatchComplete {
                    break;
                }
                assert_eq!(view.phase, Phase::HandComplete, "{game:?}: hand over");
                let game = matched.game();
                let action = AnyAction::in_game(game, Action::BeginNextHand)
                    .expect("the live game's action");
                matched.act(view.seq, action).expect("the next hand starts");
            }
            assert_eq!(
                matched.turn(),
                Turn::Idle,
                "{game:?}: nobody owes a decision at MatchComplete"
            );
        }
    }

    #[test]
    fn envelope_serialises_turn_and_the_tagged_state_together() {
        let game = AnyGame::new(Game::Hokm, Some(7), Difficulty::Normal);
        let legacy = game.view(Seat::South);
        let view = crate::api::View {
            seq: legacy.seq,
            turn: game.turn(),
            difficulty: legacy.difficulty,
            state: game.state(Seat::South),
        };
        let json = serde_json::to_value(&view).expect("envelope serialises");
        assert_eq!(
            json["turn"],
            serde_json::to_value(game.turn()).expect("turn serialises")
        );
        assert_eq!(json["difficulty"], serde_json::json!("normal"));
        assert_eq!(json["state"]["game"], serde_json::json!("hokm"));
        assert!(json["state"].get("phase").is_some());
    }

    #[test]
    fn anyaction_carries_the_games_tag_beside_the_action() {
        let any = AnyAction::Hokm(hokm::Action::CallTrump { suit: Suit::Hearts });
        assert_eq!(
            serde_json::to_string(&any).expect("AnyAction serialises"),
            r#"{"game":"hokm","action":{"type":"call_trump","suit":"hearts"}}"#
        );
        let round_trip: AnyAction =
            serde_json::from_str(r#"{"game":"shelem","action":{"type":"bid","amount":105}}"#)
                .expect("round-trips");
        assert_eq!(
            round_trip,
            AnyAction::Shelem(shelem::Action::Bid { amount: 105 })
        );
        let bidel = AnyAction::Bidel(bidel::Action::PassCards {
            cards: [
                crate::core::card::Card::new(crate::core::card::Rank::Two, Suit::Clubs),
                crate::core::card::Card::new(crate::core::card::Rank::Three, Suit::Clubs),
                crate::core::card::Card::new(crate::core::card::Rank::Four, Suit::Clubs),
            ],
        });
        assert_eq!(
            serde_json::to_string(&bidel).expect("AnyAction serialises"),
            r#"{"game":"bidel","action":{"type":"pass_cards","cards":[{"rank":"2","suit":"clubs"},{"rank":"3","suit":"clubs"},{"rank":"4","suit":"clubs"}]}}"#
        );
        assert_eq!(
            AnyAction::in_game(Game::Bidel, Action::CallTrump { suit: Suit::Hearts }),
            Err(EngineError::WrongPhase),
            "another game's flat action is not a Bidel action"
        );
    }

    #[test]
    fn an_action_tagged_for_another_game_is_refused_without_mutating() {
        let mut state = AnyGame::new(Game::Hokm, Some(7), Difficulty::Normal);
        let before = state.view(Seat::South);
        assert_eq!(
            state.act(before.seq, AnyAction::Shelem(shelem::Action::Pass)),
            Err(EngineError::WrongPhase)
        );
        assert_eq!(
            state.view(Seat::South),
            before,
            "a refused action leaves the state untouched"
        );
        assert_eq!(
            state.act(
                before.seq,
                AnyAction::Hokm(hokm::Action::CallTrump { suit: Suit::Hearts }),
            ),
            Ok(())
        );
    }
}
