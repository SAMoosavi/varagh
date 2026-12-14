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
use hokm_engine::core::card::{Card, Suit};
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
                // Hokm never emits the Shelem or Bidel phases (T5 and T1 script those).
                Phase::Auction | Phase::Passing | Phase::Discard => break,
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

    // The Shelem session (plan D5): the opening state, an auction with a bid and an overcall that
    // the humans wins, the discard, the lead that sets trump, a whole hand to its summary, and the
    // forced opener in the next hand.
    let mut shelem = step(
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

    // --- the auction: 100, an overcall at 105, then the human raises until it holds the best bid
    // and the bots pass. Every branch below is deterministic for this seed, so the script is too.
    let you = shelem.you;
    let mut turns = 0;
    while shelem.phase == Phase::Auction {
        let auction = shelem
            .auction
            .as_ref()
            .expect("a Shelem view has an auction");
        // Two forced opening bids, then the human raises whenever it does not hold the best bid.
        let must_bid = !auction.may_pass
            || turns < 2
            || (shelem.current == you && auction.high.map(|bid| bid.seat) != Some(you));
        let action = if must_bid {
            Action::Bid {
                amount: auction.legal_bids[0],
            }
        } else {
            Action::Pass
        };
        turns += 1;
        assert!(turns <= 16, "the scripted auction closes");
        shelem = step(
            &mut steps,
            &mut engine,
            Request::Act {
                seq: shelem.seq,
                action,
            },
        )
        .view;
    }
    let auction = shelem.auction.as_ref().expect("auction");
    assert_eq!(auction.declarer, Some(you), "the human holds the contract");
    assert!(auction.high.is_some());
    assert!(
        auction.legal_bids.is_empty(),
        "no bids are legal after the close"
    );
    assert!(!auction.may_pass);
    assert_eq!(shelem.phase, Phase::Discard);
    assert_eq!(shelem.current, you);
    assert_eq!(shelem.trump, None, "trump is not known before the lead");
    assert_eq!(shelem.your_hand.len(), 16, "the declarer took the widow");
    assert_eq!(shelem.legal.len(), 16);

    // --- the discard: exactly four held cards, whose JSON array length is part of the pin
    let discard: [Card; 4] = shelem.your_hand[..4]
        .try_into()
        .expect("four cards from a sixteen-card hand");
    shelem = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: shelem.seq,
            action: Action::Discard { cards: discard },
        },
    )
    .view;
    assert_eq!(shelem.phase, Phase::Playing);
    assert_eq!(
        shelem.tricks_won[you.team().index()],
        1,
        "the discard is a trick"
    );
    assert_eq!(shelem.your_hand.len(), 12);

    // --- the lead sets trump for the hand
    let lead = shelem.legal[0];
    shelem = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: shelem.seq,
            action: Action::PlayCard { card: lead },
        },
    )
    .view;
    assert_eq!(shelem.trump, Some(lead.suit));

    // --- the rest of the hand: the human plays its first legal card, the bots go through
    // `bot_turn`, exactly the path the UI takes. Bounded so a rules regression fails here.
    for _ in 0..200 {
        if shelem.phase != Phase::Playing {
            break;
        }
        if shelem.current == you {
            shelem = step(
                &mut steps,
                &mut engine,
                Request::Act {
                    seq: shelem.seq,
                    action: Action::PlayCard {
                        card: shelem.legal[0],
                    },
                },
            )
            .view;
        } else {
            let asked = step(&mut steps, &mut engine, Request::BotTurn);
            let bot = asked
                .bot
                .expect("a seat on turn that is not the human is a bot");
            shelem = step(
                &mut steps,
                &mut engine,
                Request::Act {
                    seq: shelem.seq,
                    action: bot.action,
                },
            )
            .view;
        }
    }
    assert_eq!(shelem.phase, Phase::HandComplete, "the hand ends");
    let summary = shelem
        .last_hand
        .as_ref()
        .expect("the summary is on the wire");
    let row = summary
        .shelem
        .as_ref()
        .expect("Shelem fills the shelem row");
    assert_eq!(
        summary
            .tricks
            .iter()
            .map(|won| u16::from(*won))
            .sum::<u16>(),
        13
    );
    assert_eq!(row.declarer, you);
    assert!(row.bid >= 100 && row.bid <= 165);
    assert_eq!(summary.next_hakem, None, "Shelem rotates the dealer");

    // --- the next hand: three passes, then the fourth seat's forced opening bid
    shelem = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: shelem.seq,
            action: Action::BeginNextHand,
        },
    )
    .view;
    assert_eq!(shelem.phase, Phase::Auction);
    assert_eq!(shelem.hand_no, 2);
    for _ in 0..3 {
        assert!(
            shelem.auction.as_ref().expect("auction").may_pass,
            "each of the first three may pass"
        );
        shelem = step(
            &mut steps,
            &mut engine,
            Request::Act {
                seq: shelem.seq,
                action: Action::Pass,
            },
        )
        .view;
    }
    let forced = shelem.auction.as_ref().expect("auction");
    assert!(!forced.may_pass, "the fourth seat may not pass");
    assert_eq!(forced.legal_bids.first(), Some(&100));
    let opener = shelem.current;
    shelem = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: shelem.seq,
            action: Action::Bid { amount: 100 },
        },
    )
    .view;
    assert_eq!(
        shelem.auction.as_ref().expect("auction").declarer,
        Some(opener)
    );
    assert_eq!(
        shelem.phase,
        Phase::Discard,
        "the forced bid is uncontested"
    );
    step(&mut steps, &mut engine, Request::View);

    // The Bidel session (T1): the deal, the atomic four-way pass, and the phase play enters next.
    // Seed 11 keeps the script deterministic like the other two games.
    let mut bidel = step(
        &mut steps,
        &mut engine,
        Request::StartMatch {
            game: Game::Bidel,
            seed: Some(11),
            difficulty: Difficulty::Normal,
        },
    )
    .view;
    assert_eq!(bidel.game, Game::Bidel);
    assert_eq!(bidel.phase, Phase::Passing);
    assert_eq!(bidel.target, hokm_engine::BIDEL_MATCH_TARGET);
    assert_eq!(bidel.target, 100);
    assert_eq!(
        bidel.penalties, [0; 4],
        "Bidel scores four seats, zero for now"
    );
    assert_eq!(bidel.scores, [0, 0], "no team score");
    assert_eq!(bidel.hakem, None);
    assert_eq!(bidel.trump, None);
    assert_eq!(bidel.auction, None);
    assert_eq!(bidel.hand_counts, [13, 13, 13, 13]);
    assert_eq!(bidel.your_hand.len(), 13);
    assert_eq!(bidel.legal, bidel.your_hand, "the whole hand may be passed");
    assert_eq!(
        bidel.current, bidel.you,
        "the lowest seat that has not chosen passes first"
    );

    // The human passes three cards; the other three seats answer through `bot_turn`, the same path
    // the board takes. Nothing moves until the fourth pass, then the phase becomes `Playing`.
    let cards: [Card; 3] = bidel.your_hand[..3]
        .try_into()
        .expect("three cards from a thirteen-card hand");
    bidel = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: bidel.seq,
            action: Action::PassCards { cards },
        },
    )
    .view;
    assert_eq!(bidel.phase, Phase::Passing, "one pass does not move cards");
    assert_eq!(
        bidel.hand_counts,
        [13, 13, 13, 13],
        "the exchange is atomic"
    );
    for _ in 0..3 {
        let asked = step(&mut steps, &mut engine, Request::BotTurn);
        let bot = asked
            .bot
            .expect("a seat on turn that is not the human is a bot");
        assert!(
            matches!(bot.action, Action::PassCards { .. }),
            "{:?}",
            bot.action
        );
        bidel = step(
            &mut steps,
            &mut engine,
            Request::Act {
                seq: bidel.seq,
                action: bot.action,
            },
        )
        .view;
    }
    assert_eq!(bidel.phase, Phase::Playing, "the fourth pass starts play");
    assert_eq!(bidel.hand_counts, [13, 13, 13, 13]);
    assert_eq!(bidel.your_hand.len(), 13);
    assert!(
        cards.iter().all(|card| !bidel.your_hand.contains(card)),
        "you do not keep the cards you gave"
    );
    step(&mut steps, &mut engine, Request::View);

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
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: Action::Bid { .. },
                ..
            }
        )) && reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: Action::Pass,
                ..
            }
        )),
        "the fixture carries a Shelem bid and a Shelem pass"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: Action::Discard { .. },
                ..
            }
        )),
        "the fixture carries a Shelem discard"
    );
    assert!(
        reread.iter().any(|step| step
            .response
            .view
            .auction
            .as_ref()
            .is_some_and(|auction| !auction.may_pass)),
        "the fixture carries the forced opener"
    );
    assert!(
        reread.iter().any(|step| step
            .response
            .view
            .last_hand
            .as_ref()
            .is_some_and(|hand| hand.shelem.is_some())),
        "the fixture carries a Shelem hand summary"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.game == Game::Bidel),
        "the fixture carries a Bidel session"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.phase == Phase::Passing),
        "the fixture carries Bidel's passing phase"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: Action::PassCards { .. },
                ..
            }
        )) && reread.iter().any(|step| matches!(
            step.response.bot.as_ref().map(|bot| bot.action),
            Some(Action::PassCards { .. })
        )),
        "the fixture carries both a human and a bot pass"
    );
}
