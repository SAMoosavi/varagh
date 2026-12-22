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

use hokm_engine::api::{Action, Difficulty, Engine, Game, MatchView, Phase, Request, Response};
use hokm_engine::core::card::{Card, Rank, Suit};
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

/// One card play for whichever seat is on turn, through the wire: the human's first legal card, or
/// the bot's own decision for a seat nobody is sitting at.
fn bidel_play(steps: &mut Vec<Step>, engine: &mut Engine, view: MatchView) -> MatchView {
    if view.current == view.you {
        return step(
            steps,
            engine,
            Request::Act {
                seq: view.seq,
                action: Action::PlayCard {
                    card: view.legal[0],
                },
            },
        )
        .view;
    }
    let asked = step(steps, engine, Request::BotTurn);
    let bot = asked
        .bot
        .expect("a seat on turn that is not the human is a bot");
    // `bot_turn` never mutates, so the asked view's `seq` is the one the action answers.
    step(
        steps,
        engine,
        Request::Act {
            seq: view.seq,
            action: bot.action,
        },
    )
    .view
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
    assert_eq!(shelem.target, hokm_engine::shelem::MATCH_TARGET);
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
    assert_eq!(bidel.target, hokm_engine::bidel::MATCH_TARGET);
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

    // --- play (T2): 2♣ opens the hand and is the only legal lead (AC-5), no heart and no Q♠ may be
    // played to the first trick (AC-7), the highest card of the led suit takes it (AC-9), and the
    // winner leads next.
    let two_of_clubs = Card::new(Rank::Two, Suit::Clubs);
    assert!(
        bidel.first_trick,
        "the ban applies to the trick about to be played"
    );
    let opener = bidel.current;
    assert_eq!(
        bidel.legal,
        if opener == bidel.you {
            vec![two_of_clubs]
        } else {
            Vec::new()
        },
        "only the 2♣ holder may act, and only with 2♣ (AC-5)"
    );
    for _ in 0..4 {
        bidel = bidel_play(&mut steps, &mut engine, bidel);
    }
    let first = bidel.last_trick.clone().expect("the first trick completes");
    assert_eq!(first.plays.len(), 4, "four cards make a trick");
    assert_eq!(first.plays[0], (opener, two_of_clubs), "2♣ opened the hand");
    let led = first.plays[0].1.suit;
    let highest = first
        .plays
        .iter()
        .filter(|(_, card)| card.suit == led)
        .max_by_key(|(_, card)| card.rank)
        .map(|(seat, _)| *seat);
    assert_eq!(
        Some(first.winner),
        highest,
        "the highest card of the led suit wins, whatever else was played (AC-9)"
    );
    assert_eq!(bidel.current, first.winner, "the winner leads next");
    assert!(
        !bidel.first_trick,
        "the ban is over once the first trick is complete"
    );

    // --- hearts (AC-8): a heart leaving a hand on a trick led in another suit breaks them. The
    // script plays on until that happens for this seed.
    assert!(!bidel.hearts_broken, "no heart has gone off-suit yet");
    for _ in 0..4 * 4 {
        if bidel.hearts_broken {
            break;
        }
        bidel = bidel_play(&mut steps, &mut engine, bidel);
    }
    assert!(
        bidel.hearts_broken,
        "a heart went off-suit within the scripted tricks"
    );

    // --- the hand to its summary (T4, AC-10…AC-13): the rest of the thirteen tricks, then the hand's
    // four scores, the view after it, and the next deal. The script stops at `HandComplete` +
    // `BeginNextHand` rather than `MatchComplete`: the match ends only on the hand where a total
    // reaches 100, and this seed's first-legal script needs thirteen hands to get there (measured),
    // so scripting the whole match would multiply the fixture by thirteen hands of the same shapes.
    // `bidel_winner` at the match end and the moon rule are pinned by `bidel::state`'s unit tests;
    // what this file pins is the wire a live match actually emits.
    for _ in 0..52 {
        if bidel.phase != Phase::Playing {
            break;
        }
        bidel = bidel_play(&mut steps, &mut engine, bidel);
    }
    assert_eq!(bidel.phase, Phase::HandComplete, "the hand ends");
    assert_eq!(bidel.hand_counts, [0, 0, 0, 0], "every card was played");
    assert!(bidel.legal.is_empty(), "nobody is on turn");
    let summary = bidel
        .last_hand
        .as_ref()
        .expect("the summary is on the wire");
    let row = *summary.bidel.as_ref().expect("Bidel fills the bidel row");
    assert_eq!(summary.hand_no, bidel.hand_no);
    assert_eq!(
        row.penalty.iter().sum::<u16>(),
        26,
        "thirteen hearts and Q♠"
    );
    assert_eq!(
        bidel.penalties,
        row.penalty.map(|points| -(points as i16)),
        "the four scores are the negation of the hand's four costs (AC-12)"
    );
    assert_eq!(row.moon, None, "first-legal play never shoots the moon");
    assert_eq!(summary.tricks, [0, 0], "no teams, so no tricks row");
    assert_eq!(summary.points, [0, 0], "the hand's score is `bidel`");
    assert_eq!(summary.kot, None);
    assert_eq!(summary.shelem, None);
    assert_eq!(summary.next_hakem, None, "Bidel rotates the dealer");
    assert_eq!(summary.next_dealer, bidel.dealer.next());
    assert_eq!(
        bidel.bidel_winner, None,
        "the match is still running, so no seat has won it (AC-13)"
    );
    assert_eq!(bidel.winner, None, "no team winner in Bidel");

    // --- the next deal: the dealer one seat on, hand 2 open in `Passing` and its four totals carried
    bidel = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: bidel.seq,
            action: Action::BeginNextHand,
        },
    )
    .view;
    assert_eq!(bidel.phase, Phase::Passing);
    assert_eq!(bidel.hand_no, 2);
    assert_eq!(bidel.hand_counts, [13, 13, 13, 13]);
    assert_eq!(
        bidel.penalties,
        row.penalty.map(|points| -(points as i16)),
        "the scores carry over (AC-12)"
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
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.game == Game::Bidel
                && step.response.view.last_trick.is_some()),
        "the fixture carries a Bidel trick"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.game == Game::Bidel && step.response.view.first_trick),
        "the fixture carries Bidel's first trick"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.game == Game::Bidel && step.response.view.hearts_broken),
        "the fixture carries broken hearts"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.game == Game::Bidel
                && step.response.view.phase == Phase::HandComplete),
        "the fixture carries Bidel's hand end"
    );
    assert!(
        reread.iter().any(|step| step
            .response
            .view
            .last_hand
            .as_ref()
            .is_some_and(|hand| hand.bidel.is_some())),
        "the fixture carries a Bidel hand summary"
    );
    assert!(
        reread
            .iter()
            .any(|step| step.response.view.game == Game::Bidel
                && step.response.view.penalties.iter().any(|score| *score < 0)),
        "the fixture carries the four Bidel scores, counting down from 0"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.response.bot.as_ref().map(|bot| bot.action),
            Some(Action::PlayCard { .. })
        )) && reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: Action::PlayCard { .. },
                ..
            }
        )),
        "the fixture carries both a human and a bot card"
    );
}
