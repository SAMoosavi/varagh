//! Wire contract between the Rust engine and the frontend (plan D1, D2).
//! One request in, one response out; every enum is a string on the wire.
//!
//! The envelope carries no game-specific field, no seat and no fixed-size array (plan I2, AC-1,
//! AC-8): a game's own state travels in the single `state` field, tagged by the registry id.

use serde::{Deserialize, Serialize};

use crate::games::{AnyAction, AnyGame, AnyState, Game};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Difficulty {
    Easy,
    Normal,
    Hard,
}

/// Who owes the next decision (plan D1): the bot loop reads only this.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Turn {
    Human,
    Bot,
    Idle,
}

/// The envelope (plan D1, T3): one game-specific field, `state`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct View {
    pub seq: u32,
    pub turn: Turn,
    pub difficulty: Difficulty,
    pub state: AnyState,
}

/// A bot's move, ready for the UI to present after `think_ms` (AC-32). The acting seat is derived
/// by the game from its own state, never carried on the wire.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct BotTurn {
    pub action: AnyAction,
    pub think_ms: u16,
    pub level: Difficulty,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Response {
    pub view: View,
    pub bot: Option<BotTurn>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Request {
    StartMatch {
        game: Game,
        seed: Option<u64>,
        difficulty: Difficulty,
    },
    Act {
        seq: u32,
        action: AnyAction,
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
    /// A bid was refused: below the best, a repeat, after a pass, or the top passed (AC-9).
    /// Typed so the UI can translate it.
    IllegalBid,
}

/// Owns the match; `handle` is the only mutation path.
#[derive(Debug, Default)]
pub struct Engine {
    session: Option<AnyGame>,
}

impl Engine {
    /// Applies one request. `Err` leaves the engine untouched.
    pub fn handle(&mut self, request: Request) -> Result<Response, EngineError> {
        // Only `BotTurn` asks for a move: `StartMatch`, `Act` and `View` report `bot: None`, so the
        // UI polls one explicit question and an action never smuggles a second decision along.
        let asked = matches!(request, Request::BotTurn);
        match request {
            Request::StartMatch {
                game,
                seed,
                difficulty,
            } => {
                self.session = Some(AnyGame::new(game, seed, difficulty));
            }
            Request::Act { seq, action } => {
                let session = self.session.as_mut().ok_or(EngineError::NoMatch)?;
                session.act(seq, action)?;
            }
            Request::BotTurn | Request::View => {}
        }
        let session = self.session.as_ref().ok_or(EngineError::NoMatch)?;
        // The local human sits at the game's own `LOCAL` seat; the game derives who is on turn, so
        // polling twice returns the same view and the same move.
        let bot = if asked && session.turn() == Turn::Bot {
            session.bot_turn(session.difficulty())
        } else {
            None
        };
        Ok(Response {
            view: View {
                seq: session.seq(),
                turn: session.turn(),
                difficulty: session.difficulty(),
                state: session.state(),
            },
            bot,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::card::{Card, Rank, Suit};
    use crate::core::seat::Seat;
    use crate::core::trick::TrickView;

    fn json<T: Serialize + std::fmt::Debug>(value: &T) -> String {
        match serde_json::to_string(value) {
            Ok(text) => text,
            Err(error) => panic!("serialising {value:?} failed: {error}"),
        }
    }

    fn hokm(response: Response) -> crate::hokm::View {
        match response.view.state {
            AnyState::Hokm(view) => view,
            other => panic!("expected a Hokm state, got {other:?}"),
        }
    }

    fn shelem(response: Response) -> crate::shelem::View {
        match response.view.state {
            AnyState::Shelem(view) => view,
            other => panic!("expected a Shelem state, got {other:?}"),
        }
    }

    fn bidel(response: Response) -> crate::bidel::View {
        match response.view.state {
            AnyState::Bidel(view) => view,
            other => panic!("expected a Bidel state, got {other:?}"),
        }
    }

    #[test]
    fn start_match_opens_the_trump_call_with_five_cards_each() {
        let mut engine = Engine::default();
        assert_eq!(engine.handle(Request::View), Err(EngineError::NoMatch));

        let started = match engine.handle(Request::StartMatch {
            game: Game::Hokm,
            seed: Some(42),
            difficulty: Difficulty::Hard,
        }) {
            Ok(response) => response,
            Err(error) => panic!("start failed: {error:?}"),
        };
        assert_eq!(started.bot, None);
        assert_eq!(started.view.seq, 0);
        assert_eq!(started.view.difficulty, Difficulty::Hard);
        let view = hokm(started.clone());
        assert_eq!(view.target, u16::from(crate::hokm::MATCH_TARGET));
        assert_eq!(view.scores, [0, 0]);
        assert_eq!(view.phase, crate::hokm::Phase::TrumpCall);
        assert_eq!(view.hand_no, 1);
        assert_eq!(view.hand_counts, [5, 5, 5, 5]);
        assert_eq!(view.current, view.hakem);
        assert_eq!(view.trump, None);
        assert_eq!(view.trick, None);
        assert!(view.legal.is_empty());
        assert_eq!(view.your_hand.len(), 5);
        assert_eq!(view.last_hand, None);
        assert_eq!(view.winner, None);
        let again = engine.handle(Request::View).expect("view");
        assert_eq!(again.view, started.view);
    }

    #[test]
    fn wire_shape_matches_the_typescript_mirror() {
        assert_eq!(
            json(&Request::StartMatch {
                game: Game::Hokm,
                seed: None,
                difficulty: Difficulty::Normal,
            }),
            r#"{"type":"start_match","game":"hokm","seed":null,"difficulty":"normal"}"#
        );
        assert_eq!(json(&Request::View), r#"{"type":"view"}"#);
        assert_eq!(json(&Request::BotTurn), r#"{"type":"bot_turn"}"#);
        assert_eq!(
            json(&Request::Act {
                seq: 1,
                action: AnyAction::Hokm(crate::hokm::Action::CallTrump { suit: Suit::Hearts }),
            }),
            r#"{"type":"act","seq":1,"action":{"game":"hokm","action":{"type":"call_trump","suit":"hearts"}}}"#
        );
        assert_eq!(json(&EngineError::WrongPhase), r#""wrong_phase""#);
        assert_eq!(json(&EngineError::IllegalBid), r#""illegal_bid""#);
        assert_eq!(
            json(&crate::shelem::Action::Bid { amount: 100 }),
            r#"{"type":"bid","amount":100}"#
        );
        assert_eq!(json(&crate::shelem::Action::Pass), r#"{"type":"pass"}"#);
        assert_eq!(
            json(&crate::bidel::Action::PassCards {
                cards: [
                    Card::new(Rank::Two, Suit::Clubs),
                    Card::new(Rank::Three, Suit::Clubs),
                    Card::new(Rank::Four, Suit::Clubs),
                ],
            }),
            r#"{"type":"pass_cards","cards":[{"rank":"2","suit":"clubs"},{"rank":"3","suit":"clubs"},{"rank":"4","suit":"clubs"}]}"#
        );

        let state = crate::hokm::View {
            phase: crate::hokm::Phase::Playing,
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
            json(&Response {
                view: View {
                    seq: 3,
                    turn: Turn::Bot,
                    difficulty: Difficulty::Easy,
                    state: AnyState::Hokm(state),
                },
                bot: None,
            }),
            concat!(
                r#"{"view":{"seq":3,"turn":"bot","difficulty":"easy","state":{"game":"hokm","#,
                r#""phase":"playing","target":7,"scores":[2,1],"hand_no":1,"hakem":"south","#,
                r#""dealer":"north","trump":"hearts","current":"east","#,
                r#""trick":{"led_by":"east","led_suit":"spades","#,
                r#""plays":[["east",{"rank":"7","suit":"spades"}]]},"#,
                r#""last_trick":null,"your_hand":[{"rank":"A","suit":"hearts"}],"legal":[],"#,
                r#""hand_counts":[13,12,13,13],"tricks_won":[0,0],"last_hand":null,"#,
                r#""winner":null}},"bot":null}"#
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
        let observation = crate::hokm::bot::Observation {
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

    #[test]
    fn start_match_shelem_deals_and_opens_the_auction() {
        let mut engine = Engine::default();
        let started = engine
            .handle(Request::StartMatch {
                game: Game::Shelem,
                seed: Some(7),
                difficulty: Difficulty::Normal,
            })
            .expect("start");
        assert_eq!(
            started.bot, None,
            "the auction's first turn owes no bot move yet"
        );
        let seq = started.view.seq;
        let view = shelem(started);
        assert_eq!(view.phase, crate::shelem::Phase::Auction);
        assert_eq!(view.target, crate::shelem::MATCH_TARGET);
        assert_eq!(view.target, 1200);
        assert_eq!(view.scores, [0, 0]);
        assert_eq!(seq, 0);
        assert_eq!(view.hand_no, 1);
        assert_eq!(
            view.current,
            view.dealer.next(),
            "the dealer's next seat opens"
        );
        assert_eq!(view.your_hand.len(), 12, "12 cards each, the widow aside");
        assert_eq!(view.hand_counts, [12, 12, 12, 12]);
        assert!(view.legal.is_empty(), "bidding is not card play");
        assert_eq!(view.trick, None);
        assert_eq!(view.last_hand, None);
        assert_eq!(view.winner, None);

        let auction = &view.auction;
        assert_eq!(auction.high, None);
        assert_eq!(auction.bids, [None; 4]);
        assert_eq!(auction.passed, [false; 4]);
        assert_eq!(
            auction.legal_bids,
            (100..=165).step_by(5).collect::<Vec<u16>>(),
            "the opening ladder is 100 to 165 in fives"
        );
        assert!(auction.may_pass);
        assert_eq!(auction.declarer, None);

        // The auction works; the exchange and play are T3's and are refused truthfully.
        let four = [Card::new(Rank::Two, Suit::Clubs); 4];
        for action in [
            AnyAction::Hokm(crate::hokm::Action::CallTrump { suit: Suit::Hearts }),
            AnyAction::Shelem(crate::shelem::Action::Discard { cards: four }),
            AnyAction::Shelem(crate::shelem::Action::PlayCard {
                card: Card::new(Rank::Two, Suit::Clubs),
            }),
            AnyAction::Shelem(crate::shelem::Action::BeginNextHand),
        ] {
            assert_eq!(
                engine.handle(Request::Act {
                    seq,
                    action: action.clone(),
                }),
                Err(EngineError::WrongPhase),
                "{action:?}"
            );
        }
        assert_eq!(
            engine.handle(Request::Act {
                seq,
                action: AnyAction::Shelem(crate::shelem::Action::Bid { amount: 101 }),
            }),
            Err(EngineError::IllegalBid)
        );
        assert_eq!(
            engine.handle(Request::Act {
                seq: seq + 1,
                action: AnyAction::Shelem(crate::shelem::Action::Pass),
            }),
            Err(EngineError::StaleSeq)
        );
    }

    #[test]
    fn start_match_bidel_deals_thirteen_and_opens_the_four_way_pass() {
        let mut engine = Engine::default();
        let started = engine
            .handle(Request::StartMatch {
                game: Game::Bidel,
                seed: Some(7),
                difficulty: Difficulty::Normal,
            })
            .expect("start");
        assert_eq!(started.bot, None, "the human passes first");
        let seq = started.view.seq;
        let view = bidel(started);
        assert_eq!(view.phase, crate::bidel::Phase::Passing);
        assert_eq!(view.target, crate::bidel::MATCH_TARGET);
        assert_eq!(view.target, 100);
        assert_eq!(view.penalties, [0; 4], "no points until scoring exists");
        assert_eq!(view.hand_no, 1);
        assert_eq!(
            view.current,
            crate::bidel::LOCAL,
            "the lowest seat that has not chosen"
        );
        assert_eq!(view.your_hand.len(), 13);
        assert_eq!(view.hand_counts, [13, 13, 13, 13]);
        assert_eq!(view.legal, view.your_hand, "the whole hand may be passed");
        assert_eq!(view.trick, None);

        // The human passes, then the other three seats answer through `bot_turn` — the same path the
        // board takes for every seat that is not the local human.
        let cards: [Card; 3] = view.your_hand[..3].try_into().expect("three cards");
        let mut current = engine
            .handle(Request::Act {
                seq,
                action: AnyAction::Bidel(crate::bidel::Action::PassCards { cards }),
            })
            .expect("the human's pass");
        for _ in 0..3 {
            let asked = engine.handle(Request::BotTurn).expect("bot turn");
            let bot = asked.bot.expect("a seat that is not the human is a bot");
            let action = bot.action;
            assert!(
                matches!(
                    action,
                    AnyAction::Bidel(crate::bidel::Action::PassCards { .. })
                ),
                "{action:?}"
            );
            current = engine
                .handle(Request::Act {
                    seq: asked.view.seq,
                    action,
                })
                .expect("a bot pass is legal");
        }
        let seq = current.view.seq;
        let view = bidel(current);
        assert_eq!(
            view.phase,
            crate::bidel::Phase::Playing,
            "the fourth pass starts play"
        );
        assert_eq!(view.hand_counts, [13, 13, 13, 13]);
        assert_eq!(view.your_hand.len(), 13);
        assert!(
            view.first_trick,
            "the first trick is the one about to start"
        );
        assert!(!view.hearts_broken);

        // T2: only the holder of 2♣ may act, and only with 2♣ (AC-5); everything else is refused.
        let two_of_clubs = Card::new(Rank::Two, Suit::Clubs);
        let expected = if view.current == crate::bidel::LOCAL {
            vec![two_of_clubs]
        } else {
            Vec::new()
        };
        assert_eq!(view.legal, expected, "the lead is 2♣, or nobody's turn");
        if let Some(card) = view
            .your_hand
            .iter()
            .copied()
            .find(|card| !expected.contains(card))
        {
            assert_eq!(
                engine.handle(Request::Act {
                    seq,
                    action: AnyAction::Bidel(crate::bidel::Action::PlayCard { card }),
                }),
                Err(EngineError::IllegalCard),
                "{card} is not legal on the opening lead"
            );
        }
    }
}
