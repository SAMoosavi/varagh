//! Pins the wire contract to one committed artifact (plan D2): a scripted match's every request and
//! response is written to `contract/fixture.json`, and `src/test/contract.test.ts` asserts that file
//! against the hand-written TS mirror. A Rust field or enum rename therefore fails `pnpm test`.
//!
//! The fixture is generated, not hand-edited: this test rewrites it, so the committed file always
//! shows what the current binary emits. Fixed seed ⇒ byte-identical output on every run.

use std::fs;
use std::path::PathBuf;

use hokm_engine::api::{Action, Difficulty, Engine, Phase, Request, Response};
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
    // One `view` request, so the plain variant is in the file too.
    step(&mut steps, &mut engine, Request::View);

    let json = format!(
        "{}\n",
        serde_json::to_string_pretty(&steps).expect("the fixture serialises")
    );
    let path = fixture_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).expect("contract/ is writable");
    }
    fs::write(&path, &json).expect("the fixture is written");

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
}
