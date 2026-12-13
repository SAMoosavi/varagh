//! Wire contract between the Rust engine and the frontend (plan D2).
//! One request in, one response out; every enum is a string on the wire.

use serde::{Deserialize, Serialize};

use crate::core::card::{Card, Suit};
pub use crate::core::seat::Seat;
use crate::core::seat::Team;
use crate::core::trick::PlayedCard;
use crate::hokm::GameState;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Difficulty {
    Easy,
    Normal,
    Hard,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    TrumpCall,
    Playing,
    HandComplete,
    MatchComplete,
}

/// Kot labels (AC-20): the hâkem's team took every trick, or the opponents took seven first.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kot {
    Kot,
    HakemKoti,
}

/// One action, with the acting seat derived from state (plan D2) — never carried on the wire.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    CallTrump { suit: Suit },
    PlayCard { card: Card },
    BeginNextHand,
}

/// The cards played to one completed trick, in play order, and who took it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CompletedTrick {
    pub plays: Vec<(Seat, Card)>,
    pub winner: Seat,
}

/// The public result of one hand (AC-19, AC-20). Filled in by scoring (T8).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct HandSummary {
    pub hand_no: u16,
    pub tricks: [u8; 2],
    pub points: [u8; 2],
    pub kot: Option<Kot>,
    pub next_hakem: Seat,
    pub next_dealer: Seat,
}

/// The only game state the frontend ever receives.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct MatchView {
    pub seq: u32,
    pub phase: Phase,
    pub you: Seat,
    pub difficulty: Difficulty,
    pub target: u8,
    pub scores: [u8; 2],
    pub hand_no: u16,
    pub hakem: Seat,
    pub dealer: Seat,
    pub trump: Option<Suit>,
    pub current: Seat,
    /// `None` while no card has been played to the current trick: an empty trick has no leader
    /// and no led suit, so the wire says `null` rather than inventing one.
    pub trick: Option<TrickView>,
    pub last_trick: Option<CompletedTrick>,
    pub your_hand: Vec<Card>,
    /// Empty unless this view belongs to the seat on turn.
    pub legal: Vec<Card>,
    pub hand_counts: [u8; 4],
    pub tricks_won: [u8; 2],
    pub last_hand: Option<HandSummary>,
    pub winner: Option<Team>,
}

/// Public snapshot of the trick in progress (plan D2). `core::trick::Trick` owns the rules; this
/// is its wire mirror, assembled by the Hokm layer.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct TrickView {
    pub led_by: Seat,
    pub led_suit: Suit,
    pub plays: Vec<(Seat, Card)>,
}

/// A bot's move, ready for the UI to present after `think_ms` (AC-25, AC-30).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct BotTurn {
    pub seat: Seat,
    pub action: Action,
    pub think_ms: u16,
    pub level: Difficulty,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Response {
    pub view: MatchView,
    pub bot: Option<BotTurn>,
}

/// Everything a bot policy may see: its own hand plus public information (plan D3, AC-31).
///
/// Private fields and built only by `GameState::observe(seat)`. It **physically cannot** hold
/// another seat's hand: no field, method or constructor takes one, and `hand` is a slice of the
/// observing seat's own cards, so a policy cannot read a hidden hand even deliberately.
#[derive(Debug, Serialize)]
pub struct BotObservation<'a> {
    pub(crate) seat: Seat,
    pub(crate) hand: &'a [Card],
    /// The public trick, owned because `GameState` stores the core `Trick`: one source of truth,
    /// and `None` for an empty trick (see `MatchView::trick`).
    pub(crate) trick: Option<TrickView>,
    /// Every card played this hand, in play order — public, so void tracking needs no memory.
    pub(crate) played: &'a [PlayedCard],
    /// `None` until the hâkem calls trump; a policy must not be told a suit that is not chosen.
    pub(crate) trump: Option<Suit>,
    pub(crate) hand_counts: [u8; 4],
    pub(crate) tricks_won: &'a [u8; 2],
    pub(crate) scores: [u8; 2],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Request {
    StartMatch {
        seed: Option<u64>,
        difficulty: Difficulty,
    },
    Act {
        seq: u32,
        action: Action,
    },
    BotTurn,
    View,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EngineError {
    NoMatch,
    WrongPhase,
    StaleSeq,
    IllegalCard,
    NoBotTurn,
}

/// Owns the match; `handle` is the only mutation path.
#[derive(Debug, Default)]
pub struct Engine {
    state: Option<GameState>,
}

impl Engine {
    /// Applies one request. `Err` leaves the engine untouched.
    pub fn handle(&mut self, request: Request) -> Result<Response, EngineError> {
        match request {
            Request::StartMatch { seed, difficulty } => {
                self.state = Some(GameState::new_match(seed, difficulty));
            }
            Request::Act { seq, action } => {
                self.state
                    .as_mut()
                    .ok_or(EngineError::NoMatch)?
                    .act(seq, action)?;
            }
            // The local human sits South; a match screen renders that one seat's view (plan D7).
            // Bots answer `bot: None` until policies land (T9); neither call mutates state.
            Request::BotTurn | Request::View => {}
        }
        let state = self.state.as_ref().ok_or(EngineError::NoMatch)?;
        Ok(Response {
            view: state.view(Seat::South),
            bot: None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::card::Rank;

    fn json<T: Serialize + std::fmt::Debug>(value: &T) -> String {
        match serde_json::to_string(value) {
            Ok(text) => text,
            Err(error) => panic!("serialising {value:?} failed: {error}"),
        }
    }

    #[test]
    fn start_match_opens_the_trump_call_with_five_cards_each() {
        let mut engine = Engine::default();
        assert_eq!(engine.handle(Request::View), Err(EngineError::NoMatch));

        let started = match engine.handle(Request::StartMatch {
            seed: Some(42),
            difficulty: Difficulty::Hard,
        }) {
            Ok(response) => response,
            Err(error) => panic!("start failed: {error:?}"),
        };
        assert_eq!(started.bot, None);
        let view = started.view;
        assert_eq!(view.target, crate::MATCH_TARGET);
        assert_eq!(view.scores, [0, 0]);
        assert_eq!(view.seq, 0);
        assert_eq!(view.you, Seat::South);
        assert_eq!(view.phase, Phase::TrumpCall);
        assert_eq!(view.difficulty, Difficulty::Hard);
        assert_eq!(view.hand_no, 1);
        assert_eq!(view.hand_counts, [5, 5, 5, 5]);
        assert_eq!(view.current, view.hakem);
        assert_eq!(view.trump, None);
        assert_eq!(view.trick, None);
        assert!(view.legal.is_empty());
        assert_eq!(view.your_hand.len(), 5);
        assert_eq!(view.last_hand, None);
        assert_eq!(view.winner, None);
        match engine.handle(Request::View) {
            Ok(response) => assert_eq!(response.view, view),
            Err(error) => panic!("view failed: {error:?}"),
        }
    }

    #[test]
    fn wire_shape_matches_the_typescript_mirror() {
        assert_eq!(
            json(&Request::StartMatch {
                seed: None,
                difficulty: Difficulty::Normal,
            }),
            r#"{"type":"start_match","seed":null,"difficulty":"normal"}"#
        );
        assert_eq!(json(&Request::View), r#"{"type":"view"}"#);
        assert_eq!(json(&Request::BotTurn), r#"{"type":"bot_turn"}"#);
        assert_eq!(
            json(&Request::Act {
                seq: 1,
                action: Action::CallTrump { suit: Suit::Hearts },
            }),
            r#"{"type":"act","seq":1,"action":{"type":"call_trump","suit":"hearts"}}"#
        );
        assert_eq!(json(&EngineError::WrongPhase), r#""wrong_phase""#);

        let view = MatchView {
            seq: 3,
            phase: Phase::Playing,
            you: Seat::South,
            difficulty: Difficulty::Easy,
            target: 7,
            scores: [2, 1],
            hand_no: 1,
            hakem: Seat::South,
            dealer: Seat::North,
            trump: Some(Suit::Hearts),
            current: Seat::East,
            trick: Some(TrickView {
                led_by: Seat::East,
                led_suit: Suit::Spades,
                plays: vec![(Seat::East, Card::new(Rank::Seven, Suit::Spades))],
            }),
            last_trick: None,
            your_hand: vec![Card::new(Rank::Ace, Suit::Hearts)],
            legal: Vec::new(),
            hand_counts: [13, 12, 13, 13],
            tricks_won: [0, 0],
            last_hand: None,
            winner: None,
        };
        assert_eq!(
            json(&Response { view, bot: None }),
            concat!(
                r#"{"view":{"seq":3,"phase":"playing","you":"south","difficulty":"easy","#,
                r#""target":7,"scores":[2,1],"hand_no":1,"hakem":"south","dealer":"north","#,
                r#""trump":"hearts","current":"east","#,
                r#""trick":{"led_by":"east","led_suit":"spades","#,
                r#""plays":[["east",{"rank":"7","suit":"spades"}]]},"#,
                r#""last_trick":null,"your_hand":[{"rank":"A","suit":"hearts"}],"legal":[],"#,
                r#""hand_counts":[13,12,13,13],"tricks_won":[0,0],"last_hand":null,"#,
                r#""winner":null},"bot":null}"#
            )
        );
    }

    #[test]
    fn ac31_bot_observation_holds_only_the_observing_seats_hand() {
        let hand = [
            Card::new(Rank::Ace, Suit::Hearts),
            Card::new(Rank::Two, Suit::Clubs),
        ];
        let trick = TrickView {
            led_by: Seat::South,
            led_suit: Suit::Spades,
            plays: vec![(Seat::South, Card::new(Rank::Seven, Suit::Spades))],
        };
        let observation = BotObservation {
            seat: Seat::East,
            hand: &hand,
            trick: Some(trick),
            played: &[],
            trump: Some(Suit::Hearts),
            hand_counts: [1, 1, 0, 0],
            tricks_won: &[0, 0],
            scores: [0, 0],
        };

        assert_eq!(
            json(&observation),
            concat!(
                r#"{"seat":"east","#,
                r#""hand":[{"rank":"A","suit":"hearts"},{"rank":"2","suit":"clubs"}],"#,
                r#""trick":{"led_by":"south","led_suit":"spades","#,
                r#""plays":[["south",{"rank":"7","suit":"spades"}]]},"#,
                r#""played":[],"trump":"hearts","hand_counts":[1,1,0,0],"tricks_won":[0,0],"#,
                r#""scores":[0,0]}"#
            )
        );
    }
}
