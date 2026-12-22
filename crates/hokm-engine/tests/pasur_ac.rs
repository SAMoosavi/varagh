//! T8 gap coverage through the public engine API: a full first-to-62 Pasur match, the
//! alternating first seat across real deals, the human view's turn/legal contract, and typed
//! stale-seq, wrong-phase and wrong-game refusals that leave the state untouched.

use hokm_engine::api::{Difficulty, Engine, EngineError, Request, Turn, View as ApiView};
use hokm_engine::core::card::{Card, Rank, Suit};
use hokm_engine::games::{AnyAction, AnyState, Game};
use hokm_engine::pasur::{self, Action as PasurAction, Phase, View as PasurView};
use hokm_engine::{bidel, hokm, shelem};

fn start(engine: &mut Engine, seed: u64) -> ApiView {
    let response = engine
        .handle(Request::StartMatch {
            game: Game::Pasur,
            seed: Some(seed),
            difficulty: Difficulty::Normal,
        })
        .expect("a Pasur match starts");
    assert!(response.bot.is_none(), "StartMatch carries no bot move");
    response.view
}

fn pasur_state(view: &ApiView) -> &PasurView {
    match &view.state {
        AnyState::Pasur(state) => state,
        other => panic!("expected a Pasur state, got {other:?}"),
    }
}

fn assert_unchanged(engine: &mut Engine, expected: &ApiView) {
    assert_eq!(&engine.handle(Request::View).expect("view").view, expected);
}

/// One legal move for the seat on turn: the human takes its first offered move, the bot the move
/// its own policy offers.
fn advance(engine: &mut Engine, view: &ApiView) -> ApiView {
    let response = match view.turn {
        Turn::Human => {
            let state = pasur_state(view);
            assert_eq!(state.phase, Phase::Playing);
            let legal = state.legal.first().expect("the human has a legal move");
            engine
                .handle(Request::Act {
                    seq: view.seq,
                    action: AnyAction::Pasur(PasurAction::PlayCard {
                        card: legal.card,
                        take: legal.take.clone(),
                    }),
                })
                .expect("a legal human move is accepted")
        }
        Turn::Bot => {
            let asked = engine.handle(Request::BotTurn).expect("BotTurn answered");
            let bot = asked.bot.expect("the bot seat on turn offers its move");
            engine
                .handle(Request::Act {
                    seq: view.seq,
                    action: bot.action,
                })
                .expect("the bot's offered move is accepted")
        }
        Turn::Idle => panic!("an idle phase needs BeginNextDeal or ends the match"),
    };
    assert!(response.bot.is_none(), "Act carries no bot move");
    response.view
}

#[test]
fn pasur_full_match_through_the_engine_reaches_62_with_alternating_first() {
    let mut saw_multi_deal = false;
    for seed in 0..5u64 {
        let mut engine = Engine::default();
        let opened = start(&mut engine, seed);
        assert_eq!(opened.seq, 0);
        assert_eq!(opened.difficulty, Difficulty::Normal);
        assert_eq!(opened.turn, Turn::Human);
        let initial = pasur_state(&opened);
        assert_eq!(initial.phase, Phase::Playing);
        assert_eq!(initial.target, 62);
        assert_eq!(initial.hand_no, 1);
        assert_eq!(
            initial.current,
            pasur::LOCAL,
            "the local human starts deal 1"
        );
        assert_eq!(initial.table.len(), 4);
        assert_eq!(initial.your_hand.len(), 4);
        assert_eq!(initial.deck_count, 40);
        assert_eq!(initial.scores, [0, 0]);
        assert_eq!(initial.pile_counts, [0, 0]);
        assert!(!initial.legal.is_empty());
        assert_eq!(
            engine.handle(Request::View).expect("view").view,
            opened,
            "StartMatch leaves a stable view"
        );

        let mut first = pasur::LOCAL;
        let mut hand_no = 1u16;
        let mut view = opened;
        loop {
            let completed = view.clone();
            let state = pasur_state(&completed).clone();
            match state.phase {
                Phase::Playing => {
                    match completed.turn {
                        Turn::Human => {
                            assert_eq!(state.current, pasur::LOCAL);
                            assert!(!state.legal.is_empty());
                            assert!(
                                state
                                    .legal
                                    .iter()
                                    .all(|offer| state.your_hand.contains(&offer.card)),
                                "every offered move plays a card in the human hand"
                            );
                        }
                        Turn::Bot => {
                            assert_ne!(state.current, pasur::LOCAL);
                            assert!(state.legal.is_empty(), "the human sees no moves off turn");
                        }
                        Turn::Idle => panic!("a live deal needs a deciding seat"),
                    }
                    let next = advance(&mut engine, &completed);
                    assert_eq!(next.seq, completed.seq + 1);
                    view = next;
                }
                Phase::DealComplete => {
                    assert_eq!(completed.turn, Turn::Idle);
                    assert!(state.legal.is_empty());
                    assert_eq!(state.hand_counts, [0, 0]);
                    let summary = state.last_deal.clone().expect("deal summary");
                    assert_eq!(summary.hand_no, hand_no);
                    assert_eq!(summary.totals, state.scores);
                    assert_eq!(summary.next_first, 1 - first, "first alternates each deal");
                    for seat in 0..2 {
                        let score = summary.scores[seat];
                        assert_eq!(score.cards, state.pile_counts[seat]);
                        assert_eq!(score.surs, state.surs[seat]);
                        assert_eq!(score.sur_points, u16::from(score.surs) * 5);
                        assert_eq!(
                            score.total,
                            u16::from(score.club_points)
                                + u16::from(score.aces)
                                + u16::from(score.jacks)
                                + u16::from(score.two_club_points)
                                + u16::from(score.ten_diamond_points)
                                + score.sur_points,
                            "the deal total is its parts"
                        );
                    }
                    // At a deal end no card can be played; the refusal leaves the view untouched.
                    assert_eq!(
                        engine.handle(Request::Act {
                            seq: completed.seq,
                            action: AnyAction::Pasur(PasurAction::PlayCard {
                                card: Card::new(Rank::Two, Suit::Clubs),
                                take: Vec::new(),
                            }),
                        }),
                        Err(EngineError::WrongPhase)
                    );
                    assert_unchanged(&mut engine, &completed);
                    assert!(engine
                        .handle(Request::BotTurn)
                        .expect("idle poll")
                        .bot
                        .is_none());

                    let next_first = summary.next_first;
                    first = next_first;
                    hand_no += 1;
                    if hand_no > 1 {
                        saw_multi_deal = true;
                    }
                    let next = engine
                        .handle(Request::Act {
                            seq: completed.seq,
                            action: AnyAction::Pasur(PasurAction::BeginNextDeal),
                        })
                        .expect("another deal opens");
                    assert!(next.bot.is_none());
                    view = next.view;
                    assert_eq!(view.seq, completed.seq + 1);
                    let next_state = pasur_state(&view).clone();
                    assert_eq!(next_state.phase, Phase::Playing);
                    assert_eq!(next_state.hand_no, hand_no);
                    assert_eq!(next_state.current, next_first);
                    assert_eq!(next_state.scores, state.scores, "totals carry over");
                    assert_eq!(next_state.surs, [0, 0]);
                    assert_eq!(next_state.pile_counts, [0, 0]);
                    assert_eq!(next_state.deck_count, 40);
                }
                Phase::MatchComplete => {
                    assert_eq!(completed.turn, Turn::Idle);
                    assert!(state.legal.is_empty());
                    let winner = state.winner.expect("the winner is named");
                    assert_eq!(state.target, 62);
                    assert_ne!(state.scores[0], state.scores[1]);
                    assert_eq!(winner, u8::from(state.scores[1] > state.scores[0]));
                    assert!(state.scores[usize::from(winner)] >= state.target);
                    assert_eq!(
                        engine.handle(Request::View).expect("view").view.turn,
                        Turn::Idle
                    );
                    assert_eq!(
                        engine.handle(Request::Act {
                            seq: completed.seq,
                            action: AnyAction::Pasur(PasurAction::BeginNextDeal),
                        }),
                        Err(EngineError::WrongPhase),
                        "no deal starts after the match ends"
                    );
                    assert_unchanged(&mut engine, &completed);
                    assert!(engine
                        .handle(Request::BotTurn)
                        .expect("idle poll")
                        .bot
                        .is_none());
                    break;
                }
            }
        }
    }
    assert!(
        saw_multi_deal,
        "alternation was checked across real deal transitions"
    );
}

#[test]
fn pasur_must_take_refusal_touches_nothing() {
    let mut found = false;
    'seeds: for seed in 0..32u64 {
        let mut state = pasur::GameState::new_match(Some(seed), Difficulty::Normal);
        let mut deals = 1u8;
        for _ in 0..600 {
            let view = state.view(pasur::LOCAL);
            match view.phase {
                Phase::MatchComplete => break,
                Phase::DealComplete => {
                    if deals >= 3 {
                        break;
                    }
                    deals += 1;
                    state
                        .act(state.seq(), PasurAction::BeginNextDeal)
                        .expect("the next deal starts");
                }
                Phase::Playing => {
                    let seat = view.current;
                    let legal = state.legal_moves(seat);
                    if seat == pasur::LOCAL {
                        let multi = legal.iter().find_map(|offer| {
                            let options: Vec<_> = legal
                                .iter()
                                .filter(|other| other.card == offer.card)
                                .cloned()
                                .collect();
                            (options.len() > 1).then_some((offer.card, options))
                        });
                        if let Some((card, options)) = multi {
                            let before = state.view(pasur::LOCAL);
                            let seq = state.seq();
                            assert_eq!(
                                state.act(
                                    seq,
                                    PasurAction::PlayCard {
                                        card,
                                        take: Vec::new(),
                                    }
                                ),
                                Err(EngineError::IllegalCard),
                                "a card with several take subsets must choose one"
                            );
                            assert_eq!(
                                state.view(pasur::LOCAL),
                                before,
                                "the must-take refusal changed nothing"
                            );
                            assert_eq!(state.seq(), seq, "the refusal did not advance seq");

                            let mut bogus = options[0].take.clone();
                            bogus.push(card);
                            assert_eq!(
                                state.act(seq, PasurAction::PlayCard { card, take: bogus }),
                                Err(EngineError::IllegalCard),
                                "a take that is not a real subset is refused"
                            );
                            assert_eq!(state.view(pasur::LOCAL), before);
                            assert_eq!(state.seq(), seq);

                            let chosen = options[0].clone();
                            let taken = chosen.take.len();
                            let piles = before.pile_counts[0];
                            state
                                .act(
                                    seq,
                                    PasurAction::PlayCard {
                                        card,
                                        take: chosen.take,
                                    },
                                )
                                .expect("the named real subset is accepted");
                            let after = state.view(pasur::LOCAL);
                            assert_eq!(state.seq(), seq + 1);
                            assert_eq!(after.pile_counts[0], piles + 1 + taken as u8);
                            found = true;
                            break 'seeds;
                        }
                    }
                    let next = legal.first().expect("the seat on turn has a legal move");
                    state
                        .act(
                            state.seq(),
                            PasurAction::PlayCard {
                                card: next.card,
                                take: next.take.clone(),
                            },
                        )
                        .expect("a legal play is accepted");
                }
            }
        }
    }
    assert!(
        found,
        "a real multi-option capture was reached and its refusal checked"
    );
}

#[test]
fn pasur_refuses_stale_seq_wrong_phase_and_other_games_actions_without_mutating() {
    let mut engine = Engine::default();
    assert_eq!(engine.handle(Request::View), Err(EngineError::NoMatch));
    assert_eq!(engine.handle(Request::BotTurn), Err(EngineError::NoMatch));
    assert_eq!(
        engine.handle(Request::Act {
            seq: 0,
            action: AnyAction::Pasur(PasurAction::BeginNextDeal),
        }),
        Err(EngineError::NoMatch)
    );

    let opened = start(&mut engine, 7);
    let legal = pasur_state(&opened).legal[0].clone();
    let play = AnyAction::Pasur(PasurAction::PlayCard {
        card: legal.card,
        take: legal.take.clone(),
    });

    assert_eq!(
        engine.handle(Request::Act {
            seq: opened.seq + 1,
            action: play.clone(),
        }),
        Err(EngineError::StaleSeq)
    );
    assert_unchanged(&mut engine, &opened);

    for action in [
        AnyAction::Hokm(hokm::Action::CallTrump { suit: Suit::Hearts }),
        AnyAction::Shelem(shelem::Action::Pass),
        AnyAction::Bidel(bidel::Action::BeginNextHand),
    ] {
        assert_eq!(
            engine.handle(Request::Act {
                seq: opened.seq,
                action,
            }),
            Err(EngineError::WrongPhase),
            "another game's action is refused"
        );
        assert_unchanged(&mut engine, &opened);
    }

    // Starting the next deal mid-play is the wrong phase too.
    assert_eq!(
        engine.handle(Request::Act {
            seq: opened.seq,
            action: AnyAction::Pasur(PasurAction::BeginNextDeal),
        }),
        Err(EngineError::WrongPhase)
    );
    assert_unchanged(&mut engine, &opened);

    // A table card cannot be played from the hand: refused, and nothing moves.
    let table_card = pasur_state(&opened).table[0];
    assert!(!pasur_state(&opened).your_hand.contains(&table_card));
    assert_eq!(
        engine.handle(Request::Act {
            seq: opened.seq,
            action: AnyAction::Pasur(PasurAction::PlayCard {
                card: table_card,
                take: Vec::new(),
            }),
        }),
        Err(EngineError::IllegalCard)
    );
    assert_unchanged(&mut engine, &opened);

    // Play deal 1 to its end; a card there is refused and leaves the deal result alone.
    let mut view = opened;
    while pasur_state(&view).phase == Phase::Playing {
        view = advance(&mut engine, &view);
    }
    assert_eq!(
        pasur_state(&view).phase,
        Phase::DealComplete,
        "deal 1 ends before the match"
    );
    assert_eq!(view.turn, Turn::Idle);
    assert!(engine
        .handle(Request::BotTurn)
        .expect("idle poll")
        .bot
        .is_none());
    let before = view.clone();
    assert_eq!(
        engine.handle(Request::Act {
            seq: before.seq,
            action: AnyAction::Pasur(PasurAction::PlayCard {
                card: legal.card,
                take: Vec::new(),
            }),
        }),
        Err(EngineError::WrongPhase)
    );
    assert_unchanged(&mut engine, &before);

    let next_first = pasur_state(&before)
        .last_deal
        .clone()
        .expect("deal summary")
        .next_first;
    let next = engine
        .handle(Request::Act {
            seq: before.seq,
            action: AnyAction::Pasur(PasurAction::BeginNextDeal),
        })
        .expect("begin next deal");
    assert!(next.bot.is_none());
    let next_state = pasur_state(&next.view);
    assert_eq!(next_state.phase, Phase::Playing);
    assert_eq!(next_state.hand_no, 2);
    assert_eq!(next_state.current, next_first);
    assert_eq!(next_state.scores, pasur_state(&before).scores);
}
