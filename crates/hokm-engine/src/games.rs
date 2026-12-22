//! The game registry: the one file that dispatches on which game is running (plan I1, T1).

use serde::{Deserialize, Serialize};

use crate::api::{BotTurn, Difficulty, EngineError, Turn};
use crate::bidel;
use crate::hokm::{self, GameState};
use crate::pasur;
use crate::shelem;

/// Which game a match is playing (plan D2): the registry id on the wire and in the menu.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Game {
    Hokm,
    Shelem,
    Bidel,
    Pasur,
}

/// The games the engine can hold (plan D1, D2). Each state machine lives in its own module; this
/// enum is the one dispatch point, so the command surface, the view and the fixture stay one.
#[derive(Debug)]
pub enum AnyGame {
    Hokm(GameState),
    Shelem(shelem::GameState),
    Bidel(bidel::GameState),
    Pasur(pasur::GameState),
}

/// One per-game payload, internally tagged by the registry id (plan D1, T3).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "game", rename_all = "lowercase")]
pub enum AnyState {
    Hokm(hokm::View),
    Shelem(shelem::View),
    Bidel(bidel::View),
    Pasur(pasur::View),
}

/// One action tagged by the game that owns it (plan D1, D2, T3): adjacent-tagged so each game's
/// own action keeps its `type` tag. The tag refuses a move aimed at another game.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "game", content = "action", rename_all = "lowercase")]
pub enum AnyAction {
    Hokm(hokm::Action),
    Shelem(shelem::Action),
    Bidel(bidel::Action),
    Pasur(pasur::Action),
}

impl AnyGame {
    pub fn new(game: Game, seed: Option<u64>, difficulty: Difficulty) -> Self {
        match game {
            Game::Hokm => Self::Hokm(GameState::new_match(seed, difficulty)),
            Game::Shelem => Self::Shelem(shelem::GameState::new_match(seed, difficulty)),
            Game::Bidel => Self::Bidel(bidel::GameState::new_match(seed, difficulty)),
            Game::Pasur => Self::Pasur(pasur::GameState::new_match(seed, difficulty)),
        }
    }

    pub fn game(&self) -> Game {
        match self {
            Self::Hokm(_) => Game::Hokm,
            Self::Shelem(_) => Game::Shelem,
            Self::Bidel(_) => Game::Bidel,
            Self::Pasur(_) => Game::Pasur,
        }
    }

    /// The protocol counter of the live game: the envelope's `seq`.
    pub fn seq(&self) -> u32 {
        match self {
            Self::Hokm(state) => state.seq(),
            Self::Shelem(state) => state.seq(),
            Self::Bidel(state) => state.seq(),
            Self::Pasur(state) => state.seq(),
        }
    }

    pub fn difficulty(&self) -> Difficulty {
        match self {
            Self::Hokm(state) => state.difficulty(),
            Self::Shelem(state) => state.difficulty(),
            Self::Bidel(state) => state.difficulty(),
            Self::Pasur(state) => state.difficulty(),
        }
    }

    /// The per-game payload for the local human (plan D1, D4): the envelope's `state` field.
    pub fn state(&self) -> AnyState {
        match self {
            Self::Hokm(state) => AnyState::Hokm(state.view(crate::hokm::LOCAL)),
            Self::Shelem(state) => AnyState::Shelem(state.view(crate::shelem::LOCAL)),
            Self::Bidel(state) => AnyState::Bidel(state.view(crate::bidel::LOCAL)),
            Self::Pasur(state) => AnyState::Pasur(state.view(crate::pasur::LOCAL)),
        }
    }

    /// Who owes the next decision, derived by the live game (plan D1, T3).
    pub fn turn(&self) -> Turn {
        match self {
            Self::Hokm(state) => state.turn(),
            Self::Shelem(state) => state.turn(),
            Self::Bidel(state) => state.turn(),
            Self::Pasur(state) => state.turn(),
        }
    }

    pub fn act(&mut self, seq: u32, action: AnyAction) -> Result<(), EngineError> {
        match (self, action) {
            (Self::Hokm(state), AnyAction::Hokm(action)) => state.act(seq, action),
            (Self::Shelem(state), AnyAction::Shelem(action)) => state.act(seq, action),
            (Self::Bidel(state), AnyAction::Bidel(action)) => state.act(seq, action),
            (Self::Pasur(state), AnyAction::Pasur(action)) => state.act(seq, action),
            // Another game's action is not legal in this phase (plan D2, D-note 2).
            _ => Err(EngineError::WrongPhase),
        }
    }

    /// One bot decision for the seat on turn. Hokm answers from the Hokm state; Shelem answers a
    /// bid or a pass, a discard and a card from its own state; Bidel answers its pass and its card
    /// through its own levels. Polling stays the same pure, idempotent read in every game.
    pub fn bot_turn(&self, level: Difficulty) -> Option<BotTurn> {
        match self {
            Self::Hokm(state) => state.bot_turn(level),
            Self::Shelem(state) => state.bot_turn(level),
            Self::Bidel(state) => state.bot_turn(level),
            Self::Pasur(state) => state.bot_turn(level),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::View;
    use crate::core::card::Suit;

    #[test]
    fn every_game_starts_at_seq_zero_in_its_own_view() {
        let games = [Game::Hokm, Game::Shelem, Game::Bidel, Game::Pasur];
        for game in games {
            let state = AnyGame::new(game, Some(7), Difficulty::Normal);
            assert_eq!(state.game(), game);
            assert_eq!(state.seq(), 0);
            let tag = serde_json::to_value(state.state()).expect("state serialises");
            assert_eq!(
                tag.get("game").and_then(|value| value.as_str()),
                Some(match game {
                    Game::Hokm => "hokm",
                    Game::Shelem => "shelem",
                    Game::Bidel => "bidel",
                    Game::Pasur => "pasur",
                })
            );
        }
        assert_eq!(games.len(), 4, "Hokm, Shelem, Bidel and Pasur ship");
    }

    #[test]
    fn anystate_flattens_each_games_payload_under_its_id() {
        for (game, id) in [
            (Game::Hokm, "hokm"),
            (Game::Shelem, "shelem"),
            (Game::Bidel, "bidel"),
            (Game::Pasur, "pasur"),
        ] {
            let state = AnyGame::new(game, Some(7), Difficulty::Normal);
            let any = state.state();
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

    fn current_seat(state: &AnyGame) -> crate::core::seat::Seat {
        match state.state() {
            AnyState::Hokm(view) => view.current,
            AnyState::Shelem(view) => view.current,
            AnyState::Bidel(view) => view.current,
            // Pasur's two seats are local `u8` 0/1; map them into the ring only for this helper.
            AnyState::Pasur(view) => crate::core::seat::Seat::ALL[usize::from(view.current)],
        }
    }

    fn is_hand_complete(state: &AnyGame) -> bool {
        match state.state() {
            AnyState::Hokm(view) => view.phase == hokm::Phase::HandComplete,
            AnyState::Shelem(view) => view.phase == shelem::Phase::HandComplete,
            AnyState::Bidel(view) => view.phase == bidel::Phase::HandComplete,
            AnyState::Pasur(view) => view.phase == pasur::Phase::DealComplete,
        }
    }

    fn is_match_complete(state: &AnyGame) -> bool {
        match state.state() {
            AnyState::Hokm(view) => view.phase == hokm::Phase::MatchComplete,
            AnyState::Shelem(view) => view.phase == shelem::Phase::MatchComplete,
            AnyState::Bidel(view) => view.phase == bidel::Phase::MatchComplete,
            AnyState::Pasur(view) => view.phase == pasur::Phase::MatchComplete,
        }
    }

    /// Plays with the bot policies until the phase asks nobody — a hand or the match is over.
    fn play_to_idle(state: &mut AnyGame) -> u32 {
        let mut steps = 0;
        while state.turn() != Turn::Idle {
            let action = state
                .bot_turn(Difficulty::Normal)
                .expect("the seat on turn owes a decision")
                .action;
            state.act(state.seq(), action).expect("a legal action");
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
        let action = bidel.bot_turn(Difficulty::Normal).expect("the pass").action;
        let seq = bidel.seq();
        bidel.act(seq, action).expect("a legal pass");
        assert_eq!(bidel.turn(), Turn::Bot);

        // Pasur always opens on the local human's deal 1 and alternates from there.
        let mut pasur = AnyGame::new(Game::Pasur, Some(7), Difficulty::Normal);
        assert_eq!(pasur.turn(), Turn::Human);
        match pasur.state() {
            AnyState::Pasur(view) => assert_eq!(view.current, crate::pasur::LOCAL),
            other => panic!("expected a Pasur state, got {other:?}"),
        }
        for _ in 0..3 {
            let step = match pasur.state() {
                AnyState::Pasur(view) => view.legal.into_iter().next().expect("a legal play"),
                other => panic!("expected a Pasur state, got {other:?}"),
            };
            let seq = pasur.seq();
            pasur
                .act(
                    seq,
                    AnyAction::Pasur(pasur::Action::PlayCard {
                        card: step.card,
                        take: step.take,
                    }),
                )
                .expect("the human plays");
            assert_eq!(pasur.turn(), Turn::Bot);
            let action = pasur
                .bot_turn(Difficulty::Normal)
                .expect("the bot replies")
                .action;
            let seq = pasur.seq();
            pasur.act(seq, action).expect("the bot plays");
            assert_eq!(
                pasur.turn(),
                Turn::Human,
                "the turn comes back to the human"
            );
        }

        for game in [Game::Hokm, Game::Shelem, Game::Bidel, Game::Pasur] {
            let mut hand = AnyGame::new(game, Some(7), Difficulty::Normal);
            play_to_idle(&mut hand);
            if game == Game::Pasur {
                assert!(
                    is_hand_complete(&hand) || is_match_complete(&hand),
                    "{game:?}: one deal ends the deal or the match"
                );
            } else {
                assert!(
                    is_hand_complete(&hand),
                    "{game:?}: one hand under the match target ends the hand"
                );
            }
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
                Game::Pasur => AnyGame::Pasur(pasur::GameState::with_target(
                    Some(7),
                    Difficulty::Normal,
                    1,
                )),
            };
            let mut hands = 0;
            loop {
                hands += 1;
                assert!(hands < 40, "{game:?}: the match target is reached");
                play_to_idle(&mut matched);
                if is_match_complete(&matched) {
                    break;
                }
                assert!(is_hand_complete(&matched), "{game:?}: hand over");
                let action = match matched.game() {
                    Game::Hokm => AnyAction::Hokm(hokm::Action::BeginNextHand),
                    Game::Shelem => AnyAction::Shelem(shelem::Action::BeginNextHand),
                    Game::Bidel => AnyAction::Bidel(bidel::Action::BeginNextHand),
                    Game::Pasur => AnyAction::Pasur(pasur::Action::BeginNextDeal),
                };
                matched
                    .act(matched.seq(), action)
                    .expect("the next hand starts");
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
        let view = View {
            seq: game.seq(),
            turn: game.turn(),
            difficulty: game.difficulty(),
            state: game.state(),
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
        let pasur = AnyAction::Pasur(pasur::Action::PlayCard {
            card: crate::core::card::Card::new(crate::core::card::Rank::Six, Suit::Clubs),
            take: vec![crate::core::card::Card::new(
                crate::core::card::Rank::Five,
                Suit::Diamonds,
            )],
        });
        assert_eq!(
            serde_json::to_string(&pasur).expect("AnyAction serialises"),
            r#"{"game":"pasur","action":{"type":"play_card","card":{"rank":"6","suit":"clubs"},"take":[{"rank":"5","suit":"diamonds"}]}}"#
        );
        assert_eq!(
            serde_json::to_string(&AnyAction::Pasur(pasur::Action::BeginNextDeal))
                .expect("AnyAction serialises"),
            r#"{"game":"pasur","action":{"type":"begin_next_deal"}}"#
        );
        assert!(
            serde_json::from_str::<AnyAction>(
                r#"{"game":"hokm","action":{"type":"bid","amount":105}}"#
            )
            .is_err(),
            "an action whose payload belongs to another game is refused on the wire"
        );
    }

    #[test]
    fn an_action_tagged_for_another_game_is_refused_without_mutating() {
        let mut state = AnyGame::new(Game::Hokm, Some(7), Difficulty::Normal);
        let before = state.state();
        assert_eq!(
            state.act(state.seq(), AnyAction::Shelem(shelem::Action::Pass)),
            Err(EngineError::WrongPhase)
        );
        assert_eq!(
            state.state(),
            before,
            "a refused action leaves the state untouched"
        );
        assert_eq!(
            state.act(state.seq(), AnyAction::Pasur(pasur::Action::BeginNextDeal)),
            Err(EngineError::WrongPhase)
        );
        assert_eq!(state.state(), before);
        assert_eq!(
            state.act(
                state.seq(),
                AnyAction::Hokm(hokm::Action::CallTrump { suit: Suit::Hearts }),
            ),
            Ok(())
        );
    }
}
