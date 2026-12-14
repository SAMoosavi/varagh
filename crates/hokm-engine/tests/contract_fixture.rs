//! Pins the wire contract to one committed artifact (plan D2): a scripted match's every request and
//! response is written to `contract/fixture.json`, and `src/test/contract.test.ts` asserts that file
//! against the hand-written TS mirror. A Rust field or enum rename therefore fails `pnpm test`.
//!
//! The fixture is generated, not hand-edited: `UPDATE_FIXTURE=1 cargo test --test contract_fixture`
//! rewrites it, so the committed file always shows what the current binary emits. A plain run
//! compares and fails on any difference, so a wire change cannot be absorbed by the gate that is
//! supposed to catch it. Fixed seed ⇒ byte-identical output on every run.

use std::fs;
use std::path::PathBuf;

use hokm_engine::api::{Action, Difficulty, Engine, Game, Phase, Request, Response};
use hokm_engine::core::card::Suit;
use serde::{Deserialize, Serialize};

/// One exchange, in file order. Both sides derive `Deserialize`, so the file this test writes is
/// also proven readable as the real types before it becomes the TypeScript gate's input.
#[derive(Debug, Serialize, Deserialize)]
struct Step {
    request: Request,
    response: Response,
}

fn fixture_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../contract/fixture.json")
}

fn step(steps: &mut Vec<Step>, engine: &mut Engine, request: Request) -> Response {
    let response = engine
        .handle(request)
        .unwrap_or_else(|error| panic!("scripted request {request:?} failed: {error:?}"));
    steps.push(Step {
        request,
        response: response.clone(),
    });
    response
}

#[test]
fn contract_fixture_covers_a_scripted_hand_end_to_end() {
    let mut engine = Engine::default();
    let mut steps = Vec::new();
    let mut view = step(
        &mut steps,
        &mut engine,
        Request::StartMatch {
            game: Game::Hokm,
            seed: Some(42),
            difficulty: Difficulty::Normal,
        },
    )
    .view;

    // The walk only matters for what it exercises on the wire: the trump call, both seats' plays,
    // `bot_turn` responses with `think_ms`, the summary and the trick shapes. Bounded so a rules
    // regression fails here instead of hanging.
    for _ in 0..400 {
        if view.phase == Phase::HandComplete {
            break;
        }
        let action = if view.current == view.you {
            match view.phase {
                Phase::TrumpCall => Action::CallTrump { suit: Suit::Hearts },
                Phase::Playing => Action::PlayCard {
                    card: view.legal[0],
                },
                // Hokm never emits the Shelem phases (T5 scripts those).
                Phase::Auction | Phase::Discard => break,
                Phase::HandComplete | Phase::MatchComplete => break,
            }
        } else {
            let asked = step(&mut steps, &mut engine, Request::BotTurn);
            let bot = asked
                .bot
                .expect("a seat on turn that is not the human is a bot");
            view = step(
                &mut steps,
                &mut engine,
                Request::Act {
                    seq: view.seq,
                    action: bot.action,
                },
            )
            .view;
            continue;
        };
        view = step(
            &mut steps,
            &mut engine,
            Request::Act {
                seq: view.seq,
                action,
            },
        )
        .view;
    }
    assert_eq!(
        view.phase,
        Phase::HandComplete,
        "the script ends on a hand end"
    );
    // The button the UI presses at every hand end is on the wire: `BeginNextHand` and the view it
    // produces (a fresh trump call, one hand further on) belong to the pin as well.
    let next = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: view.seq,
            action: Action::BeginNextHand,
        },
    )
    .view;
    assert_eq!(
        next.phase,
        Phase::TrumpCall,
        "the next hand opens with a trump call"
    );
    assert_eq!(next.hand_no, view.hand_no + 1, "the hand number advances");
    // One `view` request, so the plain variant is in the file too.
    step(&mut steps, &mut engine, Request::View);

    // The Shelem session pins the second game's opening state (T1). A bid, the forced opener, the
    // discard, the lead and the hand summary are scripted in T5, once the rules exist (plan D5).
    let shelem = step(
        &mut steps,
        &mut engine,
        Request::StartMatch {
            game: Game::Shelem,
            seed: Some(7),
            difficulty: Difficulty::Normal,
        },
    )
    .view;
    assert_eq!(shelem.game, Game::Shelem);
    assert_eq!(shelem.phase, Phase::Auction);
    assert_eq!(shelem.target, hokm_engine::SHELEM_MATCH_TARGET);
    assert_eq!(shelem.target, 1200);
    assert_eq!(shelem.scores, [0, 0]);
    assert_eq!(shelem.hakem, None);
    assert_eq!(shelem.current, shelem.dealer.next());
    assert_eq!(shelem.your_hand.len(), 12, "the deal gives twelve cards");
    assert_eq!(shelem.hand_counts, [12, 12, 12, 12]);
    let auction = shelem.auction.as_ref().expect("Shelem shows an auction");
    assert_eq!(auction.high, None);
    assert_eq!(auction.bids, [None; 4]);
    assert_eq!(auction.passed, [false; 4]);
    assert_eq!(auction.legal_bids.first(), Some(&100));
    assert_eq!(auction.legal_bids.last(), Some(&165));
    assert!(auction.may_pass);
    assert_eq!(auction.declarer, None);

    let json = format!(
        "{}\n",
        serde_json::to_string_pretty(&steps).expect("the fixture serialises")
    );
    let path = fixture_path();
    if std::env::var("UPDATE_FIXTURE").as_deref() == Ok("1") {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("contract/ is writable");
        }
        fs::write(&path, &json).expect("the fixture is written");
    } else {
        let committed = fs::read_to_string(&path).unwrap_or_default();
        assert_eq!(
            committed, json,
            "contract/fixture.json does not match what this binary emits: run with UPDATE_FIXTURE=1 \
             and review the diff"
        );
    }

    // Read it back as the real types: the file is the contract, not a string blob.
    let reread: Vec<Step> = serde_json::from_str(&json).expect("the fixture round-trips");
    assert_eq!(reread.len(), steps.len());
    assert!(
        reread.iter().any(|step| step.response.bot.is_some()),
        "the fixture carries a bot turn"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.last_trick.is_some()),
        "the fixture carries a completed trick"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.last_hand.is_some()),
        "the fixture carries the hand summary"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: Action::BeginNextHand,
                ..
            }
        )),
        "the fixture carries the between-hands action"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.game == Game::Shelem),
        "the fixture carries a Shelem session"
    );
}
