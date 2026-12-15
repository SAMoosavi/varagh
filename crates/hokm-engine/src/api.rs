//! Wire contract between the Rust engine and the frontend (plan D2).
//! One request in, one response out; every enum is a string on the wire.

use serde::{Deserialize, Serialize};

use crate::bidel;
use crate::core::card::{Card, Suit};
pub use crate::core::seat::Seat;
use crate::core::seat::Team;
use crate::core::trick::PlayedCard;
use crate::hokm::GameState;
use crate::rng::Rng;
use crate::shelem;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Difficulty {
    Easy,
    Normal,
    Hard,
}

/// Which game a match is playing (plan D2). The view carries it so one board serves both.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Game {
    Hokm,
    Shelem,
    Bidel,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    TrumpCall,
    Auction,
    /// Bidel's three-card exchange, answered by all four seats before any card moves (plan D3).
    Passing,
    Discard,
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
///
/// `Discard`'s fixed four-card array is the wire's guarantee that 3 or 5 cards cannot be expressed
/// at all (plan D2, AC-16); `PassCards` gives Bidel the same guarantee for its three-card pass.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    CallTrump { suit: Suit },
    Bid { amount: u16 },
    Pass,
    Discard { cards: [Card; 4] },
    PassCards { cards: [Card; 3] },
    PlayCard { card: Card },
    BeginNextHand,
}

/// A seat and the value it offered (AC-10): the best bid and its holder in one typed pair.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Bid {
    pub seat: Seat,
    pub amount: u16,
}

/// The public auction, present from the first deal until the hand ends (plan D2).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuctionView {
    /// The best bid so far, `None` until the first bid: the UI never derives the auction state.
    pub high: Option<Bid>,
    /// Each seat's last value offered, indexed by `Seat as usize`.
    pub bids: [Option<u16>; 4],
    /// Seats that passed, which is final (AC-10).
    pub passed: [bool; 4],
    /// The complete legal set for the seat on turn, exactly (AC-9).
    pub legal_bids: Vec<u16>,
    /// False only for the fourth seat when the three before it passed with no bid (AC-12).
    pub may_pass: bool,
    /// `None` until the auction closes (AC-13).
    pub declarer: Option<Seat>,
}

/// The cards played to one completed trick, in play order, and who took it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CompletedTrick {
    pub plays: Vec<(Seat, Card)>,
    pub winner: Seat,
}

/// One Shelem hand's breakdown (AC-25), numbers only (plan D3): no field can hold a card, so the
/// widow and the discard have nowhere to leak into.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ShelemHand {
    pub declarer: Seat,
    pub bid: u16,
    pub card_points: [u16; 2],
    pub trick_points: [u16; 2],
    pub made: bool,
    pub slam: bool,
}

/// One Bidel hand's breakdown (plan D2, AC-10, AC-11): four seats and the moon, numbers only.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct BidelHand {
    /// Penalty points this hand, indexed by `Seat as usize`; the moon rule replaces them.
    pub penalty: [u16; 4],
    /// The seat that took all 26, if one did (AC-11).
    pub moon: Option<Seat>,
}

/// The public result of one hand (AC-19, AC-20, AC-25).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct HandSummary {
    pub hand_no: u16,
    pub tricks: [u8; 2],
    pub points: [u16; 2],
    /// Hokm's kot label; `None` in Shelem, which has no kot.
    pub kot: Option<Kot>,
    /// Hokm's next caller; `None` in Shelem, which rotates the dealer instead (plan D2).
    pub next_hakem: Option<Seat>,
    pub next_dealer: Seat,
    /// Present in Shelem, `None` in Hokm.
    pub shelem: Option<ShelemHand>,
    /// Present in Bidel, `None` in the team games (plan D2).
    pub bidel: Option<BidelHand>,
}

/// Bidel's pass direction (AC-3): the three ways the exchange moves three cards. Named on the wire
/// so the board renders the engine's cycle (`bidel::passing::direction`) instead of a copy of it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PassDirection {
    Right,
    Left,
    Across,
}

/// The only game state the frontend ever receives.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchView {
    pub seq: u32,
    pub phase: Phase,
    /// Which game this view belongs to: the renderer picks surfaces, never rules (plan D2).
    pub game: Game,
    pub you: Seat,
    pub difficulty: Difficulty,
    pub target: u16,
    /// The team score: Hokm's points or Shelem's totals, `[team A, team B]`. Bidel has no teams and
    /// leaves this zero; its four per-seat totals are `penalties` (plan D2).
    pub scores: [u16; 2],
    pub hand_no: u16,
    /// Hokm's hâkem; `None` in Shelem, which has a declarer in `auction` instead.
    pub hakem: Option<Seat>,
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
    /// Present for Shelem from the deal until the hand ends; `None` in Hokm (plan D2).
    pub auction: Option<AuctionView>,
    pub winner: Option<Team>,
    /// Bidel's match winner by seat: the fewest penalties, or `None` at `MatchComplete` when the
    /// final-hand tie-break cannot separate two seats — a drawn match (AC-13). Always `None` in
    /// Hokm and Shelem, whose winner is `winner` (teams), and while a Bidel match is running.
    pub bidel_winner: Option<Seat>,
    /// Bidel's per-seat score, indexed by `Seat as usize`: four seats, not two teams. Everyone
    /// starts at 0 and each hand takes its points away, so it is never positive and `-100` loses:
    /// the negation of the engine's internal penalty cost. Zeros in Hokm and Shelem, whose score is
    /// `scores` (plan D2).
    pub penalties: [i16; 4],
    /// Bidel's broken hearts: until a heart has gone off-suit on an earlier trick, a heart may not be
    /// led (AC-8). Always `false` in Hokm and Shelem, which have no such rule.
    pub hearts_broken: bool,
    /// Bidel's first trick, from the deal until that trick is complete: no heart and no Q♠ may be
    /// played to it (AC-7). Always `false` in Hokm and Shelem.
    pub first_trick: bool,
    /// Bidel's pass direction this hand (AC-3), from the engine's own cycle: `None` on the hand that
    /// does not pass, and always in Hokm and Shelem, which have no exchange.
    pub pass_direction: Option<PassDirection>,
}

/// Public snapshot of the trick in progress (plan D2). `core::trick::Trick` owns the rules; this
/// is its wire mirror, assembled by the Hokm layer.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrickView {
    pub led_by: Seat,
    pub led_suit: Suit,
    pub plays: Vec<(Seat, Card)>,
}

/// A bot's move, ready for the UI to present after `think_ms` (AC-32).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct BotTurn {
    pub seat: Seat,
    pub action: Action,
    pub think_ms: u16,
    pub level: Difficulty,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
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
    pub(crate) scores: [u16; 2],
    /// The public auction in Shelem, `None` in Hokm. Bidding needs it; the widow stays
    /// unrepresentable (plan D2, D3). Owned because the auction view is rebuilt per read.
    pub(crate) auction: Option<AuctionView>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Request {
    StartMatch {
        game: Game,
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
    /// Shelem's auction refused a bid: below the best, a repeat, after passing, or 165 passed
    /// (AC-9). Typed so the UI can translate it.
    IllegalBid,
}

/// Owns the match; `handle` is the only mutation path.
#[derive(Debug, Default)]
pub struct Engine {
    session: Option<Session>,
}

/// The games the engine can hold (plan D1, D2). Each state machine lives in its own module; this
/// enum is the one dispatch point, so the command surface, the view and the fixture stay one.
#[derive(Debug)]
enum Session {
    Hokm(GameState),
    Shelem(shelem::GameState),
    Bidel(bidel::GameState),
}

impl Session {
    fn view(&self, seat: Seat) -> MatchView {
        match self {
            Self::Hokm(state) => state.view(seat),
            Self::Shelem(state) => state.view(seat),
            Self::Bidel(state) => state.view(seat),
        }
    }

    fn act(&mut self, seq: u32, action: Action) -> Result<(), EngineError> {
        match self {
            Self::Hokm(state) => state.act(seq, action),
            Self::Shelem(state) => state.act(seq, action),
            Self::Bidel(state) => state.act(seq, action),
        }
    }

    /// One bot decision for the seat on turn. Hokm answers from the Hokm state; Shelem answers a
    /// bid or a pass, a discard and a card from its own state (T10); Bidel answers its pass and its
    /// card through its own levels (T7). Polling stays the same pure, idempotent read in every game.
    fn bot_turn(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        match self {
            Self::Hokm(state) => bot_turn(state, seat, level),
            Self::Shelem(state) => state.bot_turn(seat, level),
            Self::Bidel(state) => state.bot_turn(seat, level),
        }
    }
}

/// One bot decision for the seat on turn, at the given level.
///
/// The RNG is *derived* from `(seed, seq, seat)` rather than advanced, so this is a pure function
/// of the state: calling `bot_turn` twice returns the same move (plan D4, D5) and the sim replays
/// exactly. `None` when the phase has no decision or it is not this seat's turn.
pub fn bot_turn(state: &GameState, seat: Seat, level: Difficulty) -> Option<BotTurn> {
    let view = state.view(seat);
    if view.current != seat {
        return None;
    }
    let observation = state.observe(seat);
    let policy = crate::bot::for_level(level);
    let mut rng = Rng::derive(state.seed(), view.seq, seat);
    let action = match view.phase {
        Phase::TrumpCall => Action::CallTrump {
            suit: policy.call_trump(&observation, &mut rng),
        },
        Phase::Playing => Action::PlayCard {
            card: policy.choose(&observation, &view.legal, &mut rng),
        },
        // Hokm never enters the Shelem or Bidel phases; their decisions belong to their modules.
        Phase::Auction | Phase::Discard | Phase::Passing => return None,
        Phase::HandComplete | Phase::MatchComplete => return None,
    };
    Some(BotTurn {
        seat,
        action,
        think_ms: think_ms(state.seed(), view.seq, seat),
        level,
    })
}

/// Presentation time for one decision, in `350..=1500` ms (AC-32, assumption A7).
///
/// Engine-owned so it is testable over 10⁴ samples in Rust, and a pure function of the decision's
/// address, so a repeated `bot_turn` never changes how long the UI waits.
pub fn think_ms(seed: u64, seq: u32, seat: Seat) -> u16 {
    const FLOOR: u16 = 350;
    const CEILING: u16 = 1_500;
    let span = u64::from(CEILING - FLOOR + 1);
    FLOOR + Rng::derive(seed, seq, seat).below(span) as u16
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
                self.session = Some(match game {
                    Game::Hokm => Session::Hokm(GameState::new_match(seed, difficulty)),
                    Game::Shelem => Session::Shelem(shelem::GameState::new_match(seed, difficulty)),
                    Game::Bidel => Session::Bidel(bidel::GameState::new_match(seed, difficulty)),
                });
            }
            Request::Act { seq, action } => {
                self.session
                    .as_mut()
                    .ok_or(EngineError::NoMatch)?
                    .act(seq, action)?;
            }
            Request::BotTurn | Request::View => {}
        }
        let session = self.session.as_ref().ok_or(EngineError::NoMatch)?;
        // The local human sits South; East/North/West are bots (plan D7). Nothing is mutated, so
        // polling twice returns the same view and the same move.
        let bot = if asked {
            let view = session.view(Seat::South);
            if view.current == Seat::South {
                None
            } else {
                session.bot_turn(view.current, view.difficulty)
            }
        } else {
            None
        };
        Ok(Response {
            view: session.view(Seat::South),
            bot,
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
            game: Game::Hokm,
            seed: Some(42),
            difficulty: Difficulty::Hard,
        }) {
            Ok(response) => response,
            Err(error) => panic!("start failed: {error:?}"),
        };
        assert_eq!(started.bot, None);
        let view = started.view;
        assert_eq!(view.game, Game::Hokm);
        assert_eq!(view.target, u16::from(crate::MATCH_TARGET));
        assert_eq!(view.scores, [0, 0]);
        assert_eq!(view.seq, 0);
        assert_eq!(view.you, Seat::South);
        assert_eq!(view.phase, Phase::TrumpCall);
        assert_eq!(view.difficulty, Difficulty::Hard);
        assert_eq!(view.hand_no, 1);
        assert_eq!(view.hand_counts, [5, 5, 5, 5]);
        assert_eq!(view.current, view.hakem.expect("Hokm has a hâkem"));
        assert_eq!(view.auction, None);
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
                action: Action::CallTrump { suit: Suit::Hearts },
            }),
            r#"{"type":"act","seq":1,"action":{"type":"call_trump","suit":"hearts"}}"#
        );
        assert_eq!(json(&EngineError::WrongPhase), r#""wrong_phase""#);
        assert_eq!(json(&EngineError::IllegalBid), r#""illegal_bid""#);
        assert_eq!(
            json(&Action::Bid { amount: 100 }),
            r#"{"type":"bid","amount":100}"#
        );
        assert_eq!(json(&Action::Pass), r#"{"type":"pass"}"#);
        assert_eq!(
            json(&Action::PassCards {
                cards: [
                    Card::new(Rank::Two, Suit::Clubs),
                    Card::new(Rank::Three, Suit::Clubs),
                    Card::new(Rank::Four, Suit::Clubs),
                ],
            }),
            r#"{"type":"pass_cards","cards":[{"rank":"2","suit":"clubs"},{"rank":"3","suit":"clubs"},{"rank":"4","suit":"clubs"}]}"#
        );

        let view = MatchView {
            seq: 3,
            phase: Phase::Playing,
            game: Game::Hokm,
            you: Seat::South,
            difficulty: Difficulty::Easy,
            target: 7,
            scores: [2, 1],
            hand_no: 1,
            hakem: Some(Seat::South),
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
            auction: None,
            winner: None,
            bidel_winner: None,
            penalties: [0; 4],
            hearts_broken: false,
            first_trick: false,
            pass_direction: None,
        };
        assert_eq!(
            json(&Response { view, bot: None }),
            concat!(
                r#"{"view":{"seq":3,"phase":"playing","game":"hokm","you":"south","#,
                r#""difficulty":"easy","target":7,"scores":[2,1],"hand_no":1,"#,
                r#""hakem":"south","dealer":"north","#,
                r#""trump":"hearts","current":"east","#,
                r#""trick":{"led_by":"east","led_suit":"spades","#,
                r#""plays":[["east",{"rank":"7","suit":"spades"}]]},"#,
                r#""last_trick":null,"your_hand":[{"rank":"A","suit":"hearts"}],"legal":[],"#,
                r#""hand_counts":[13,12,13,13],"tricks_won":[0,0],"last_hand":null,"#,
                r#""auction":null,"winner":null,"bidel_winner":null,"penalties":[0,0,0,0],"#,
                r#""hearts_broken":false,"first_trick":false,"pass_direction":null},"bot":null}"#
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
            auction: None,
        };

        assert_eq!(
            json(&observation),
            concat!(
                r#"{"seat":"east","#,
                r#""hand":[{"rank":"A","suit":"hearts"},{"rank":"2","suit":"clubs"}],"#,
                r#""trick":{"led_by":"south","led_suit":"spades","#,
                r#""plays":[["south",{"rank":"7","suit":"spades"}]]},"#,
                r#""played":[],"trump":"hearts","hand_counts":[1,1,0,0],"tricks_won":[0,0],"#,
                r#""scores":[0,0],"auction":null}"#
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
        let view = started.view;
        assert_eq!(view.game, Game::Shelem);
        assert_eq!(view.phase, Phase::Auction);
        assert_eq!(view.target, crate::SHELEM_MATCH_TARGET);
        assert_eq!(view.target, 1200);
        assert_eq!(view.scores, [0, 0]);
        assert_eq!(view.seq, 0);
        assert_eq!(view.hand_no, 1);
        assert_eq!(view.hakem, None, "Shelem has a declarer, not a hâkem");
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

        let auction = view
            .auction
            .clone()
            .expect("the auction is present from the deal");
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
            Action::CallTrump { suit: Suit::Hearts },
            Action::Discard { cards: four },
            Action::PlayCard {
                card: Card::new(Rank::Two, Suit::Clubs),
            },
            Action::BeginNextHand,
        ] {
            assert_eq!(
                engine.handle(Request::Act {
                    seq: view.seq,
                    action,
                }),
                Err(EngineError::WrongPhase),
                "{action:?}"
            );
        }
        assert_eq!(
            engine.handle(Request::Act {
                seq: view.seq,
                action: Action::Bid { amount: 101 },
            }),
            Err(EngineError::IllegalBid)
        );
        assert_eq!(
            engine.handle(Request::Act {
                seq: view.seq + 1,
                action: Action::Pass,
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
        let view = started.view;
        assert_eq!(view.game, Game::Bidel);
        assert_eq!(view.phase, Phase::Passing);
        assert_eq!(view.target, crate::BIDEL_MATCH_TARGET);
        assert_eq!(view.target, 100);
        assert_eq!(view.penalties, [0; 4], "no points until scoring exists");
        assert_eq!(view.scores, [0, 0], "Bidel has no team score");
        assert_eq!(view.hand_no, 1);
        assert_eq!(
            view.current,
            Seat::South,
            "the lowest seat that has not chosen"
        );
        assert_eq!(view.you, Seat::South);
        assert_eq!(view.your_hand.len(), 13);
        assert_eq!(view.hand_counts, [13, 13, 13, 13]);
        assert_eq!(view.legal, view.your_hand, "the whole hand may be passed");
        assert_eq!(view.hakem, None);
        assert_eq!(view.auction, None);
        assert_eq!(view.trick, None);

        // The human passes, then the other three seats answer through `bot_turn` — the same path the
        // board takes for every seat that is not the local human.
        let cards: [Card; 3] = view.your_hand[..3].try_into().expect("three cards");
        let mut view = engine
            .handle(Request::Act {
                seq: view.seq,
                action: Action::PassCards { cards },
            })
            .expect("the human's pass")
            .view;
        for _ in 0..3 {
            let asked = engine.handle(Request::BotTurn).expect("bot turn");
            let bot = asked.bot.expect("a seat that is not the human is a bot");
            let action = bot.action;
            assert!(matches!(action, Action::PassCards { .. }), "{action:?}");
            view = engine
                .handle(Request::Act {
                    seq: view.seq,
                    action,
                })
                .expect("a bot pass is legal")
                .view;
        }
        assert_eq!(view.phase, Phase::Playing, "the fourth pass starts play");
        assert_eq!(view.hand_counts, [13, 13, 13, 13]);
        assert_eq!(view.your_hand.len(), 13);
        assert!(
            view.first_trick,
            "the first trick is the one about to start"
        );
        assert!(!view.hearts_broken);

        // T2: only the holder of 2♣ may act, and only with 2♣ (AC-5); everything else is refused.
        let two_of_clubs = Card::new(Rank::Two, Suit::Clubs);
        let expected = if view.current == view.you {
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
                    seq: view.seq,
                    action: Action::PlayCard { card },
                }),
                Err(EngineError::IllegalCard),
                "{card} is not legal on the opening lead"
            );
        }
    }
}
