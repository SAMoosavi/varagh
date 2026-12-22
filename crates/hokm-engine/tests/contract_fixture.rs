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

use hokm_engine::api::{Difficulty, Engine, Request, Response, View};
use hokm_engine::bidel::{self, Action as BidelAction, Phase as BidelPhase};
use hokm_engine::core::card::{Card, Rank, Suit};
use hokm_engine::games::{AnyAction, AnyState, Game};
use hokm_engine::hokm::{self, Action as HokmAction, Phase as HokmPhase};
use hokm_engine::pasur::{self, Action as PasurAction, Phase as PasurPhase};
use hokm_engine::shelem::{self, Action as ShelemAction, Phase as ShelemPhase};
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

fn hokm_state(view: &View) -> &hokm::View {
    match &view.state {
        AnyState::Hokm(state) => state,
        other => panic!("expected a Hokm state, got {other:?}"),
    }
}

fn shelem_state(view: &View) -> &shelem::View {
    match &view.state {
        AnyState::Shelem(state) => state,
        other => panic!("expected a Shelem state, got {other:?}"),
    }
}

fn bidel_state(view: &View) -> &bidel::View {
    match &view.state {
        AnyState::Bidel(state) => state,
        other => panic!("expected a Bidel state, got {other:?}"),
    }
}

fn pasur_state(view: &View) -> &pasur::View {
    match &view.state {
        AnyState::Pasur(state) => state,
        other => panic!("expected a Pasur state, got {other:?}"),
    }
}

fn has_last_trick(view: &View) -> bool {
    match &view.state {
        AnyState::Hokm(state) => state.last_trick.is_some(),
        AnyState::Shelem(state) => state.last_trick.is_some(),
        AnyState::Bidel(state) => state.last_trick.is_some(),
        AnyState::Pasur(_) => false,
    }
}

fn has_last_hand(view: &View) -> bool {
    match &view.state {
        AnyState::Hokm(state) => state.last_hand.is_some(),
        AnyState::Shelem(state) => state.last_hand.is_some(),
        AnyState::Bidel(state) => state.last_hand.is_some(),
        AnyState::Pasur(state) => state.last_deal.is_some(),
    }
}

fn is_play_card(action: &AnyAction) -> bool {
    matches!(
        action,
        AnyAction::Hokm(HokmAction::PlayCard { .. })
            | AnyAction::Shelem(ShelemAction::PlayCard { .. })
            | AnyAction::Bidel(BidelAction::PlayCard { .. })
            | AnyAction::Pasur(PasurAction::PlayCard { .. })
    )
}

fn step(steps: &mut Vec<Step>, engine: &mut Engine, request: Request) -> Response {
    let response = engine
        .handle(request.clone())
        .unwrap_or_else(|error| panic!("scripted request {request:?} failed: {error:?}"));
    steps.push(Step {
        request,
        response: response.clone(),
    });
    response
}

/// One card play for whichever seat is on turn, through the wire: the human's first legal card, or
/// the bot's own decision for a seat nobody is sitting at.
fn bidel_play(steps: &mut Vec<Step>, engine: &mut Engine, view: View) -> View {
    let state = bidel_state(&view);
    let seq = view.seq;
    if state.current == bidel::LOCAL {
        return step(
            steps,
            engine,
            Request::Act {
                seq,
                action: AnyAction::Bidel(BidelAction::PlayCard {
                    card: state.legal[0],
                }),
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
            seq,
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
        let state = hokm_state(&view);
        if state.phase == HokmPhase::HandComplete {
            break;
        }
        let seq = view.seq;
        let action = if state.current == hokm::LOCAL {
            match state.phase {
                HokmPhase::TrumpCall => {
                    AnyAction::Hokm(HokmAction::CallTrump { suit: Suit::Hearts })
                }
                HokmPhase::Playing => AnyAction::Hokm(HokmAction::PlayCard {
                    card: state.legal[0],
                }),
                HokmPhase::HandComplete | HokmPhase::MatchComplete => break,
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
                    seq,
                    action: bot.action,
                },
            )
            .view;
            continue;
        };
        view = step(&mut steps, &mut engine, Request::Act { seq, action }).view;
    }
    assert_eq!(
        hokm_state(&view).phase,
        HokmPhase::HandComplete,
        "the script ends on a hand end"
    );
    // The button the UI presses at every hand end is on the wire: `BeginNextHand` and the view it
    // produces (a fresh trump call, one hand further on) belong to the pin as well.
    let next = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: view.seq,
            action: AnyAction::Hokm(HokmAction::BeginNextHand),
        },
    )
    .view;
    assert_eq!(
        hokm_state(&next).phase,
        HokmPhase::TrumpCall,
        "the next hand opens with a trump call"
    );
    assert_eq!(
        hokm_state(&next).hand_no,
        hokm_state(&view).hand_no + 1,
        "the hand number advances"
    );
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
    assert!(matches!(&shelem.state, AnyState::Shelem(_)));
    let initial = shelem_state(&shelem);
    assert_eq!(initial.phase, ShelemPhase::Auction);
    assert_eq!(initial.target, shelem::MATCH_TARGET);
    assert_eq!(initial.target, 1200);
    assert_eq!(initial.scores, [0, 0]);
    assert_eq!(initial.current, initial.dealer.next());
    assert_eq!(initial.your_hand.len(), 12, "the deal gives twelve cards");
    assert_eq!(initial.hand_counts, [12, 12, 12, 12]);
    let auction = &initial.auction;
    assert_eq!(auction.high, None);
    assert_eq!(auction.bids, [None; 4]);
    assert_eq!(auction.passed, [false; 4]);
    assert_eq!(auction.legal_bids.first(), Some(&100));
    assert_eq!(auction.legal_bids.last(), Some(&165));
    assert!(auction.may_pass);
    assert_eq!(auction.declarer, None);

    // --- the auction: 100, an overcall at 105, then the human raises until it holds the best bid
    // and the bots pass. Every branch below is deterministic for this seed, so the script is too.
    let you = shelem::LOCAL;
    let mut turns = 0;
    while shelem_state(&shelem).phase == ShelemPhase::Auction {
        let state = shelem_state(&shelem);
        let auction = &state.auction;
        // Two forced opening bids, then the human raises whenever it does not hold the best bid.
        let must_bid = !auction.may_pass
            || turns < 2
            || (state.current == you && auction.high.map(|bid| bid.seat) != Some(you));
        let action = if must_bid {
            ShelemAction::Bid {
                amount: auction.legal_bids[0],
            }
        } else {
            ShelemAction::Pass
        };
        let seq = shelem.seq;
        turns += 1;
        assert!(turns <= 16, "the scripted auction closes");
        shelem = step(
            &mut steps,
            &mut engine,
            Request::Act {
                seq,
                action: AnyAction::Shelem(action),
            },
        )
        .view;
    }
    let state = shelem_state(&shelem);
    let auction = &state.auction;
    assert_eq!(auction.declarer, Some(you), "the human holds the contract");
    assert!(auction.high.is_some());
    assert!(
        auction.legal_bids.is_empty(),
        "no bids are legal after the close"
    );
    assert!(!auction.may_pass);
    assert_eq!(state.phase, ShelemPhase::Discard);
    assert_eq!(state.current, you);
    assert_eq!(state.trump, None, "trump is not known before the lead");
    assert_eq!(state.your_hand.len(), 16, "the declarer took the widow");
    assert_eq!(state.legal.len(), 16);

    // --- the discard: exactly four held cards, whose JSON array length is part of the pin
    let discard: [Card; 4] = shelem_state(&shelem).your_hand[..4]
        .try_into()
        .expect("four cards from a sixteen-card hand");
    shelem = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: shelem.seq,
            action: AnyAction::Shelem(ShelemAction::Discard { cards: discard }),
        },
    )
    .view;
    let state = shelem_state(&shelem);
    assert_eq!(state.phase, ShelemPhase::Playing);
    assert_eq!(
        state.tricks_won[you.team().index()],
        1,
        "the discard is a trick"
    );
    assert_eq!(state.your_hand.len(), 12);

    // --- the lead sets trump for the hand
    let lead = shelem_state(&shelem).legal[0];
    shelem = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: shelem.seq,
            action: AnyAction::Shelem(ShelemAction::PlayCard { card: lead }),
        },
    )
    .view;
    assert_eq!(shelem_state(&shelem).trump, Some(lead.suit));

    // --- the rest of the hand: the human plays its first legal card, the bots go through
    // `bot_turn`, exactly the path the UI takes. Bounded so a rules regression fails here.
    for _ in 0..200 {
        let state = shelem_state(&shelem);
        if state.phase != ShelemPhase::Playing {
            break;
        }
        let seq = shelem.seq;
        if state.current == you {
            let card = state.legal[0];
            shelem = step(
                &mut steps,
                &mut engine,
                Request::Act {
                    seq,
                    action: AnyAction::Shelem(ShelemAction::PlayCard { card }),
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
                    seq,
                    action: bot.action,
                },
            )
            .view;
        }
    }
    let state = shelem_state(&shelem);
    assert_eq!(state.phase, ShelemPhase::HandComplete, "the hand ends");
    let summary = state
        .last_hand
        .as_ref()
        .expect("the summary is on the wire");
    let row = &summary.shelem;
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

    // --- the next hand: three passes, then the fourth seat's forced opening bid
    shelem = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: shelem.seq,
            action: AnyAction::Shelem(ShelemAction::BeginNextHand),
        },
    )
    .view;
    assert_eq!(shelem_state(&shelem).phase, ShelemPhase::Auction);
    assert_eq!(shelem_state(&shelem).hand_no, 2);
    for _ in 0..3 {
        let state = shelem_state(&shelem);
        assert!(state.auction.may_pass, "each of the first three may pass");
        let seq = shelem.seq;
        shelem = step(
            &mut steps,
            &mut engine,
            Request::Act {
                seq,
                action: AnyAction::Shelem(ShelemAction::Pass),
            },
        )
        .view;
    }
    let state = shelem_state(&shelem);
    let forced = &state.auction;
    assert!(!forced.may_pass, "the fourth seat may not pass");
    assert_eq!(forced.legal_bids.first(), Some(&100));
    let opener = state.current;
    let seq = shelem.seq;
    shelem = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq,
            action: AnyAction::Shelem(ShelemAction::Bid { amount: 100 }),
        },
    )
    .view;
    let state = shelem_state(&shelem);
    assert_eq!(state.auction.declarer, Some(opener));
    assert_eq!(
        state.phase,
        ShelemPhase::Discard,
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
    assert!(matches!(&bidel.state, AnyState::Bidel(_)));
    let state = bidel_state(&bidel);
    assert_eq!(state.phase, BidelPhase::Passing);
    assert_eq!(state.target, bidel::MATCH_TARGET);
    assert_eq!(state.target, 100);
    assert_eq!(
        state.penalties, [0; 4],
        "Bidel scores four seats, zero for now"
    );
    assert_eq!(state.hand_counts, [13, 13, 13, 13]);
    assert_eq!(state.your_hand.len(), 13);
    assert_eq!(state.legal, state.your_hand, "the whole hand may be passed");
    assert_eq!(
        state.current,
        bidel::LOCAL,
        "the lowest seat that has not chosen passes first"
    );

    // The human passes three cards; the other three seats answer through `bot_turn`, the same path
    // the board takes. Nothing moves until the fourth pass, then the phase becomes `Playing`.
    let cards: [Card; 3] = bidel_state(&bidel).your_hand[..3]
        .try_into()
        .expect("three cards from a thirteen-card hand");
    bidel = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: bidel.seq,
            action: AnyAction::Bidel(BidelAction::PassCards { cards }),
        },
    )
    .view;
    assert_eq!(
        bidel_state(&bidel).phase,
        BidelPhase::Passing,
        "one pass does not move cards"
    );
    assert_eq!(
        bidel_state(&bidel).hand_counts,
        [13, 13, 13, 13],
        "the exchange is atomic"
    );
    for _ in 0..3 {
        let asked = step(&mut steps, &mut engine, Request::BotTurn);
        let bot = asked
            .bot
            .expect("a seat on turn that is not the human is a bot");
        assert!(
            matches!(bot.action, AnyAction::Bidel(BidelAction::PassCards { .. })),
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
    assert_eq!(
        bidel_state(&bidel).phase,
        BidelPhase::Playing,
        "the fourth pass starts play"
    );
    assert_eq!(bidel_state(&bidel).hand_counts, [13, 13, 13, 13]);
    assert_eq!(bidel_state(&bidel).your_hand.len(), 13);
    assert!(
        cards
            .iter()
            .all(|card| !bidel_state(&bidel).your_hand.contains(card)),
        "you do not keep the cards you gave"
    );

    // --- play (T2): 2♣ opens the hand and is the only legal lead (AC-5), no heart and no Q♠ may be
    // played to the first trick (AC-7), the highest card of the led suit takes it (AC-9), and the
    // winner leads next.
    let two_of_clubs = Card::new(Rank::Two, Suit::Clubs);
    let state = bidel_state(&bidel);
    assert!(
        state.first_trick,
        "the ban applies to the trick about to be played"
    );
    let opener = state.current;
    assert_eq!(
        state.legal,
        if opener == bidel::LOCAL {
            vec![two_of_clubs]
        } else {
            Vec::new()
        },
        "only the 2♣ holder may act, and only with 2♣ (AC-5)"
    );
    for _ in 0..4 {
        bidel = bidel_play(&mut steps, &mut engine, bidel);
    }
    let state = bidel_state(&bidel);
    let first = state.last_trick.clone().expect("the first trick completes");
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
    assert_eq!(state.current, first.winner, "the winner leads next");
    assert!(
        !state.first_trick,
        "the ban is over once the first trick is complete"
    );

    // --- hearts (AC-8): a heart leaving a hand on a trick led in another suit breaks them. The
    // script plays on until that happens for this seed.
    assert!(
        !bidel_state(&bidel).hearts_broken,
        "no heart has gone off-suit yet"
    );
    for _ in 0..4 * 4 {
        if bidel_state(&bidel).hearts_broken {
            break;
        }
        bidel = bidel_play(&mut steps, &mut engine, bidel);
    }
    assert!(
        bidel_state(&bidel).hearts_broken,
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
        if bidel_state(&bidel).phase != BidelPhase::Playing {
            break;
        }
        bidel = bidel_play(&mut steps, &mut engine, bidel);
    }
    let state = bidel_state(&bidel);
    assert_eq!(state.phase, BidelPhase::HandComplete, "the hand ends");
    assert_eq!(state.hand_counts, [0, 0, 0, 0], "every card was played");
    assert!(state.legal.is_empty(), "nobody is on turn");
    let summary = state
        .last_hand
        .as_ref()
        .expect("the summary is on the wire");
    let row = summary.bidel;
    assert_eq!(summary.hand_no, state.hand_no);
    assert_eq!(
        row.penalty.iter().sum::<u16>(),
        26,
        "thirteen hearts and Q♠"
    );
    assert_eq!(
        state.penalties,
        row.penalty.map(|points| -(points as i16)),
        "the four scores are the negation of the hand's four costs (AC-12)"
    );
    assert_eq!(row.moon, None, "first-legal play never shoots the moon");
    assert_eq!(summary.next_dealer, state.dealer.next());
    assert_eq!(
        state.bidel_winner, None,
        "the match is still running, so no seat has won it (AC-13)"
    );

    // --- the next deal: the dealer one seat on, hand 2 open in `Passing` and its four totals carried
    bidel = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq: bidel.seq,
            action: AnyAction::Bidel(BidelAction::BeginNextHand),
        },
    )
    .view;
    let state = bidel_state(&bidel);
    assert_eq!(state.phase, BidelPhase::Passing);
    assert_eq!(state.hand_no, 2);
    assert_eq!(state.hand_counts, [13, 13, 13, 13]);
    assert_eq!(
        state.penalties,
        row.penalty.map(|points| -(points as i16)),
        "the scores carry over (AC-12)"
    );
    step(&mut steps, &mut engine, Request::View);
    let mut pasur = step(
        &mut steps,
        &mut engine,
        Request::StartMatch {
            game: Game::Pasur,
            seed: Some(5),
            difficulty: Difficulty::Normal,
        },
    )
    .view;
    assert!(matches!(&pasur.state, AnyState::Pasur(_)));
    let initial = pasur_state(&pasur);
    assert_eq!(initial.phase, PasurPhase::Playing);
    assert_eq!(initial.target, pasur::MATCH_TARGET);
    assert_eq!(initial.target, 62);
    assert_eq!(initial.hand_no, 1);
    assert_eq!(initial.current, pasur::LOCAL);
    assert_eq!(initial.your_hand.len(), 4);
    assert_eq!(initial.table.len(), 4);
    assert!(
        initial.table.iter().all(|card| card.rank != Rank::Jack),
        "opening jacks return to the deck"
    );
    assert_eq!(initial.deck_count, 40);
    assert_eq!(initial.hand_counts, [4, 4]);
    assert_eq!(initial.pile_counts, [0, 0]);
    assert_eq!(initial.surs, [0, 0]);
    assert_eq!(initial.scores, [0, 0]);
    assert_eq!(initial.winner, None);
    assert!(initial.last_deal.is_none());
    assert!(initial.last_action.is_none());
    assert!(!initial.legal.is_empty());

    // One scripted deal through bot_turn: the human picks a multi-subset capture when the board
    // offers one and otherwise a clearing capture when it can, and takes every other decision from
    // its own first legal move.
    let mut saw_multi = false;
    let mut saw_sur = false;
    let mut saw_jack_no_sur = false;
    let mut saw_last_no_sur = false;
    let mut saw_sweep = false;
    for _ in 0..80 {
        let state = pasur_state(&pasur);
        if state.phase != PasurPhase::Playing {
            break;
        }
        let seq = pasur.seq;
        let response = if state.current == pasur::LOCAL {
            let legal = state.legal.clone();
            let table = state.table.clone();
            let multi = state.your_hand.iter().find_map(|card| {
                let options: Vec<_> = legal
                    .iter()
                    .filter(|moves| moves.card == *card)
                    .cloned()
                    .collect();
                (options.len() > 1).then_some(options)
            });
            let clearing = legal
                .iter()
                .find(|moves| moves.take.len() == table.len() && !moves.take.is_empty());
            let chosen = if let Some(options) = &multi {
                saw_multi = true;
                options[1].clone()
            } else if let Some(clear) = clearing {
                clear.clone()
            } else {
                legal[0].clone()
            };
            step(
                &mut steps,
                &mut engine,
                Request::Act {
                    seq,
                    action: AnyAction::Pasur(PasurAction::PlayCard {
                        card: chosen.card,
                        take: chosen.take,
                    }),
                },
            )
        } else {
            let asked = step(&mut steps, &mut engine, Request::BotTurn);
            let bot = asked
                .bot
                .expect("a seat on turn that is not the human is a bot");
            step(
                &mut steps,
                &mut engine,
                Request::Act {
                    seq,
                    action: bot.action,
                },
            )
        };
        pasur = response.view;
        let after = pasur_state(&pasur);
        if let Some(last) = &after.last_action {
            saw_sur |= last.sur;
            if let Some(reason) = last.no_sur {
                match reason {
                    pasur::NoSur::Jack => saw_jack_no_sur = true,
                    pasur::NoSur::Last => saw_last_no_sur = true,
                }
            }
            saw_sweep |= !last.sweep.is_empty();
            assert_eq!(
                last.sweeper.is_some(),
                !last.sweep.is_empty(),
                "sweeper is set exactly when the sweep is non-empty"
            );
        }
    }
    assert!(
        saw_multi,
        "the scripted deal picks among several capture subsets"
    );
    assert!(saw_sur, "the scripted deal scores a sur");
    assert!(
        saw_jack_no_sur && saw_last_no_sur,
        "the scripted deal shows both non-sur reasons"
    );
    assert!(saw_sweep, "the scripted deal sweeps the last table cards");
    let state = pasur_state(&pasur);
    assert_eq!(state.phase, PasurPhase::DealComplete, "the deal ends");
    assert_eq!(state.hand_counts, [0, 0], "every card was played");
    assert_eq!(state.deck_count, 0, "the deck is empty");
    assert!(state.legal.is_empty(), "nobody is on turn");
    let summary = state
        .last_deal
        .clone()
        .expect("the deal summary is on the wire");
    assert_eq!(summary.hand_no, state.hand_no);
    assert_eq!(
        summary.totals, state.scores,
        "the summary carries the totals"
    );
    assert_eq!(summary.next_first, 1, "the first player alternates");
    assert_eq!(state.winner, None, "one deal cannot reach 62");
    let deal_scores = state.scores;
    let seq = pasur.seq;

    pasur = step(
        &mut steps,
        &mut engine,
        Request::Act {
            seq,
            action: AnyAction::Pasur(PasurAction::BeginNextDeal),
        },
    )
    .view;
    let next = pasur_state(&pasur);
    assert_eq!(next.phase, PasurPhase::Playing);
    assert_eq!(next.hand_no, 2);
    assert_eq!(next.current, 1, "the other seat starts the next deal");
    assert_eq!(next.deck_count, 40);
    assert_eq!(next.hand_counts, [4, 4]);
    assert_eq!(next.scores, deal_scores, "the match totals carry over");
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
            .any(|step| has_last_trick(&step.response.view)),
        "the fixture carries a completed trick"
    );
    assert!(
        reread.iter().any(|step| has_last_hand(&step.response.view)),
        "the fixture carries the hand summary"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: AnyAction::Hokm(HokmAction::BeginNextHand),
                ..
            }
        )),
        "the fixture carries the between-hands action"
    );
    assert!(
        reread
            .iter()
            .any(|step| matches!(&step.response.view.state, AnyState::Shelem(_))),
        "the fixture carries a Shelem session"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: AnyAction::Shelem(ShelemAction::Bid { .. }),
                ..
            }
        )) && reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: AnyAction::Shelem(ShelemAction::Pass),
                ..
            }
        )),
        "the fixture carries a Shelem bid and a Shelem pass"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: AnyAction::Shelem(ShelemAction::Discard { .. }),
                ..
            }
        )),
        "the fixture carries a Shelem discard"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Shelem(state) if !state.auction.may_pass
        )),
        "the fixture carries the forced opener"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Shelem(state) if state.last_hand.is_some()
        )),
        "the fixture carries a Shelem hand summary"
    );
    assert!(
        reread
            .iter()
            .any(|step| matches!(&step.response.view.state, AnyState::Bidel(_))),
        "the fixture carries a Bidel session"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Bidel(state) if state.phase == BidelPhase::Passing
        )),
        "the fixture carries Bidel's passing phase"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: AnyAction::Bidel(BidelAction::PassCards { .. }),
                ..
            }
        )) && reread.iter().any(|step| matches!(
            step.response.bot.as_ref().map(|bot| &bot.action),
            Some(AnyAction::Bidel(BidelAction::PassCards { .. }))
        )),
        "the fixture carries both a human and a bot pass"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Bidel(state) if state.last_trick.is_some()
        )),
        "the fixture carries a Bidel trick"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Bidel(state) if state.first_trick
        )),
        "the fixture carries Bidel's first trick"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Bidel(state) if state.hearts_broken
        )),
        "the fixture carries broken hearts"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Bidel(state) if state.phase == BidelPhase::HandComplete
        )),
        "the fixture carries Bidel's hand end"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Bidel(state) if state.last_hand.is_some()
        )),
        "the fixture carries a Bidel hand summary"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Bidel(state) if state.penalties.iter().any(|score| *score < 0)
        )),
        "the fixture carries the four Bidel scores, counting down from 0"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.response.bot.as_ref().map(|bot| &bot.action),
            Some(action) if is_play_card(action)
        )) && reread.iter().any(|step| matches!(
            &step.request,
            Request::Act {
                action,
                ..
            } if is_play_card(action)
        )),
        "the fixture carries both a human and a bot card"
    );
    assert!(
        reread
            .iter()
            .any(|step| matches!(&step.response.view.state, AnyState::Pasur(_))),
        "the fixture carries a Pasur session"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.request,
            Request::Act {
                action: AnyAction::Pasur(PasurAction::PlayCard { take, .. }),
                ..
            } if take.len() > 1
        )),
        "the fixture carries a chosen multi-card capture subset"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Pasur(state) if state.last_action.as_ref().is_some_and(|last| last.sur)
        )),
        "the fixture carries a sur"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Pasur(state) if state.last_action.as_ref().is_some_and(|last| last.no_sur.is_some())
        )),
        "the fixture carries a non-sur table clear"
    );
    assert!(
        reread.iter().any(|step| matches!(
            step.request,
            Request::Act {
                action: AnyAction::Pasur(PasurAction::BeginNextDeal),
                ..
            }
        )),
        "the fixture carries Pasur's next-deal action"
    );
    assert!(
        reread.iter().any(|step| matches!(
            &step.response.view.state,
            AnyState::Pasur(state) if state.last_deal.is_some()
        )),
        "the fixture carries a Pasur deal summary"
    );
}
