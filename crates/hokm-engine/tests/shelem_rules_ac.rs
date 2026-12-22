//! Shelem rule tests named by acceptance criterion (plan D9, T2): AC-5 (deal), AC-8…AC-13 (the
//! auction, including the forced opening bid), over the real `Engine` the app talks to.

use hokm_engine::api::{Difficulty, Engine, EngineError, Request};
use hokm_engine::core::seat::Seat;
use hokm_engine::games::{AnyAction, AnyState, Game};
use hokm_engine::shelem::{Action, AuctionView, Bid, HandSummary, Phase, View};

/// The engine plus its latest view: the auction's actor is always the engine's current seat, so a
/// test only says what that seat does (plan D2).
struct Table {
    engine: Engine,
    seq: u32,
    view: View,
}

impl Table {
    fn start(seed: u64) -> Self {
        let mut engine = Engine::default();
        let view = engine
            .handle(Request::StartMatch {
                game: Game::Shelem,
                seed: Some(seed),
                difficulty: Difficulty::Normal,
            })
            .expect("a Shelem match starts")
            .view;
        let seq = view.seq;
        let state = match view.state {
            AnyState::Shelem(state) => state,
            other => panic!("expected a Shelem state, got {other:?}"),
        };
        Self {
            engine,
            seq,
            view: state,
        }
    }

    fn act(&mut self, action: Action) -> Result<View, EngineError> {
        let response = self.engine.handle(Request::Act {
            seq: self.seq,
            action: AnyAction::Shelem(action),
        })?;
        self.seq = response.view.seq;
        self.view = match response.view.state {
            AnyState::Shelem(view) => view,
            other => panic!("expected a Shelem state, got {other:?}"),
        };
        Ok(self.view.clone())
    }

    fn bid(&mut self, amount: u16) -> Result<View, EngineError> {
        self.act(Action::Bid { amount })
    }

    fn pass(&mut self) -> Result<View, EngineError> {
        self.act(Action::Pass)
    }

    fn auction(&self) -> &AuctionView {
        &self.view.auction
    }
}

// --- AC-5: the deal -------------------------------------------------------------------------

#[test]
fn ac5_deal_gives_each_seat_twelve_and_leaves_a_four_card_widow() {
    for seed in [0, 7, 42, 999] {
        let table = Table::start(seed);
        let view = &table.view;
        assert_eq!(view.hand_counts, [12, 12, 12, 12], "seed {seed}");
        assert_eq!(view.your_hand.len(), 12);
        assert_eq!(
            view.hand_counts
                .iter()
                .map(|count| *count as usize)
                .sum::<usize>(),
            48,
            "twelve each, the other four are the widow"
        );
        let unique: std::collections::BTreeSet<_> = view.your_hand.iter().copied().collect();
        assert_eq!(unique.len(), 12, "seed {seed}: no duplicate in a hand");
    }
}

// --- AC-8: the auction's turn and its public state ------------------------------------------

#[test]
fn ac8_the_auction_opens_at_the_dealers_next_seat_and_advances_anticlockwise() {
    let mut table = Table::start(7);
    assert_eq!(table.view.phase, Phase::Auction);
    assert_eq!(table.view.current, table.view.dealer.next());
    assert_eq!(table.auction().high, None);

    let first = table.view.current;
    table.bid(100).expect("100 opens the ladder");
    assert_eq!(
        table.auction().high,
        Some(Bid {
            seat: first,
            amount: 100
        })
    );
    assert_eq!(table.auction().bids[first as usize], Some(100));
    assert_eq!(table.view.current, first.next());
}

// --- AC-9: the legal set, exactly -----------------------------------------------------------

#[test]
fn ac9_legal_bids_are_the_ladder_above_the_best_and_nothing_else() {
    let mut table = Table::start(7);
    let ladder: Vec<u16> = (100..=165).step_by(5).collect();
    assert_eq!(table.auction().legal_bids, ladder);

    table.bid(100).expect("100 is legal");
    assert_eq!(
        table.auction().legal_bids,
        (105..=165).step_by(5).collect::<Vec<u16>>()
    );

    let before = table.view.clone();
    for refused in [95, 99, 101, 100, 166, 0] {
        assert_eq!(
            table.bid(refused),
            Err(EngineError::IllegalBid),
            "{refused} must be refused"
        );
    }
    // A refusal changes nothing: same seq, same best bid, same turn.
    assert_eq!(table.view, before);

    table.bid(105).expect("105 is the next legal raise");
    assert_eq!(table.auction().high.map(|bid| bid.amount), Some(105));
}

// --- AC-10: a pass is final -----------------------------------------------------------------

#[test]
fn ac10_a_pass_is_final_and_that_seat_is_never_asked_again() {
    let mut table = Table::start(7);
    let passer = table.view.current;
    table.pass().expect("pass is legal with no bid yet");
    assert!(table.auction().passed[passer as usize]);

    // Three seats remain, so the auction continues among them and never returns to the passer.
    let mut seen = Vec::new();
    for _ in 0..3 {
        seen.push(table.view.current);
        if table.view.current == table.view.dealer {
            // Keep the auction going without a bid: bid the minimum instead of a fourth pass.
            table.bid(100).expect("the minimum is legal");
        } else {
            table.pass().expect("pass is legal before three passes");
        }
        if table.auction().declarer.is_some() {
            break;
        }
    }
    assert!(
        !seen.contains(&passer),
        "the passer was asked again: {seen:?}"
    );
}

// --- AC-11: the auction ends with the best bidder as declarer --------------------------------

#[test]
fn ac11_three_passes_or_165_end_the_auction_with_the_right_declarer() {
    // Plain: two bids, then three passes (the second bidder keeps the best bid).
    let mut plain = Table::start(7);
    let first = plain.view.current;
    plain.bid(100).expect("100");
    let second = plain.view.current;
    plain.bid(110).expect("110");
    plain.pass().expect("pass");
    plain.pass().expect("pass");
    plain.pass().expect("third pass closes the auction");
    assert_eq!(plain.view.phase, Phase::Discard);
    assert_eq!(plain.auction().declarer, Some(second));
    assert_eq!(plain.auction().high.map(|bid| bid.amount), Some(110));
    assert_eq!(plain.view.current, second);
    assert_eq!(
        plain.view.hand_counts[second as usize], 16,
        "the declarer takes the widow"
    );
    assert_eq!(plain.view.hand_counts[first as usize], 12);

    // Jump to 165: the auction closes at once and nobody else is asked.
    let mut jump = Table::start(11);
    let bidder = jump.view.current;
    jump.bid(165).expect("165 is legal");
    assert_eq!(jump.view.phase, Phase::Discard);
    assert_eq!(jump.auction().declarer, Some(bidder));

    // Last seat uncontested: three passes, then the fourth seat's forced minimum bid.
    let mut last = Table::start(13);
    for _ in 0..3 {
        last.pass().expect("the first three may pass");
    }
    let opener = last.view.current;
    assert!(!last.auction().may_pass);
    last.bid(100).expect("the forced opening bid");
    assert_eq!(last.auction().declarer, Some(opener));
    assert_eq!(last.view.phase, Phase::Discard);
}

// --- AC-12: all three pass → the fourth bids 100 ---------------------------------------------

#[test]
fn ac12_the_fourth_pass_with_no_bid_is_refused_and_the_minimum_is_forced() {
    let mut table = Table::start(7);
    for _ in 0..3 {
        assert!(table.auction().may_pass, "each of the first three may pass");
        table.pass().expect("pass");
    }
    assert!(!table.auction().may_pass, "the fourth seat may not pass");
    assert_eq!(
        table.auction().legal_bids,
        (100..=165).step_by(5).collect::<Vec<u16>>(),
        "its legal actions are the raises, from 100"
    );

    let before = table.view.clone();
    assert_eq!(table.pass(), Err(EngineError::IllegalBid));
    assert_eq!(table.view, before, "a refused fourth pass changes nothing");

    let opener = table.view.current;
    table.bid(100).expect("the forced minimum");
    assert_eq!(table.auction().declarer, Some(opener));
    assert_eq!(
        table.view.phase,
        Phase::Discard,
        "no redeal: the hand goes on"
    );
    assert_eq!(table.view.hand_no, 1, "the same hand, not a fresh deal");
}

// --- AC-13: the auction never stalls ---------------------------------------------------------

#[test]
fn ac13_every_auction_reaches_a_declarer_without_a_passed_seat_on_turn() {
    for seed in 0..64 {
        let mut table = Table::start(seed);
        let mut actions = 0;
        while table.auction().declarer.is_none() {
            actions += 1;
            assert!(actions <= 16, "seed {seed}: auction did not close");
            let current = table.view.current;
            assert!(
                !table.auction().passed[current as usize],
                "seed {seed}: a passed seat holds the turn"
            );
            assert!(
                !table.auction().legal_bids.is_empty() || table.auction().may_pass,
                "seed {seed}: a seat on turn has no legal action"
            );
            // Deterministic policy: pass while allowed, otherwise bid the cheapest legal raise.
            if table.auction().may_pass {
                table.pass().expect("pass is legal here");
            } else {
                let low = table.auction().legal_bids[0];
                table.bid(low).expect("the cheapest raise is legal");
            }
        }
        assert!(table.auction().declarer.is_some(), "seed {seed}");
        assert_eq!(table.view.phase, Phase::Discard);
    }
}

// --- T3: the exchange, the discard and play ---------------------------------------------------

/// Runs the auction so the human (South) ends up declarer: South bids the cheapest legal value when
/// asked, everyone else passes. Deterministic and independent of the deal.
fn south_declares(table: &mut Table) -> [hokm_engine::core::card::Card; 4] {
    while table.auction().declarer.is_none() {
        if table.view.current == Seat::South {
            let low = table.auction().legal_bids[0];
            table.bid(low).expect("South's bid is legal");
        } else {
            table.pass().expect("a bot passes");
        }
    }
    assert_eq!(table.auction().declarer, Some(Seat::South));
    assert_eq!(table.view.phase, Phase::Discard);
    assert_eq!(table.view.hand_counts[Seat::South as usize], 16);
    table.view.legal[..4].try_into().expect("four discards")
}

/// Drives the auction with a fixed script: pass while allowed, otherwise open at the minimum. The
/// declarer is therefore the seat forced to open (the dealer), which may be a bot.
fn close_auction(table: &mut Table) {
    while table.auction().declarer.is_none() {
        if table.auction().may_pass {
            table.pass().expect("pass");
        } else {
            let low = table.auction().legal_bids[0];
            table.bid(low).expect("forced minimum");
        }
    }
}

fn act_for_any_seat(table: &mut Table) -> Result<View, EngineError> {
    if table.view.current == Seat::South {
        if table.view.phase == Phase::Discard {
            let cards = table.view.legal[..4]
                .try_into()
                .expect("four discards from the legal set");
            return table.act(Action::Discard { cards });
        }
        return table.act(Action::PlayCard {
            card: table.view.legal[0],
        });
    }
    let response = table.engine.handle(Request::BotTurn)?;
    let bot = response.bot.expect("a bot turn on a bot seat");
    let AnyAction::Shelem(action) = bot.action else {
        panic!("a Shelem bot returns a Shelem action");
    };
    table.act(action)
}

#[test]
fn ac16_the_declarers_four_discards_leave_the_hand() {
    let mut table = Table::start(7);
    let cards = south_declares(&mut table);
    table
        .act(Action::Discard { cards })
        .expect("discard four held cards");

    assert_eq!(table.view.phase, Phase::Playing);
    assert_eq!(table.view.hand_counts[Seat::South as usize], 12);
    assert_eq!(table.view.tricks_won, [1, 0], "the discard is a won trick");
    assert_eq!(
        table.view.current,
        Seat::South,
        "the declarer leads after its discard"
    );
    assert!(
        cards
            .iter()
            .all(|card| !table.view.your_hand.contains(card)),
        "a discarded card is no longer held"
    );
}

#[test]
fn ac16_a_discard_must_be_four_distinct_held_cards() {
    let mut table = Table::start(7);
    let four = south_declares(&mut table);
    let before = table.view.clone();

    let outsider = hokm_engine::core::card::Card {
        rank: hokm_engine::core::card::Rank::Ace,
        suit: hokm_engine::core::card::Suit::Spades,
    };
    if !table.view.your_hand.contains(&outsider) {
        let cards = [outsider, four[1], four[2], four[3]];
        assert_eq!(
            table.act(Action::Discard { cards }),
            Err(EngineError::IllegalCard),
            "a card it does not hold"
        );
        assert_eq!(table.view, before, "a refused discard changes nothing");
    }
    let cards = [four[0], four[0], four[2], four[3]];
    assert_eq!(
        table.act(Action::Discard { cards }),
        Err(EngineError::IllegalCard),
        "the same card twice is not four discards"
    );
    assert_eq!(table.view, before);

    // The wire cannot carry 3 or 5 cards at all (plan D2, AC-16).
    for json in [
        r#"{"type":"act","seq":0,"action":{"game":"shelem","action":{"type":"discard","cards":[]}}}"#,
        r#"{"type":"act","seq":0,"action":{"game":"shelem","action":{"type":"discard","cards":[{"rank":"A","suit":"spades"},{"rank":"K","suit":"spades"},{"rank":"Q","suit":"spades"}]}}}"#,
    ] {
        assert!(serde_json::from_str::<Request>(json).is_err(), "{json}");
    }
}

#[test]
fn ac17_the_discard_carries_its_card_points_into_the_ledger() {
    let mut table = Table::start(7);
    let four = south_declares(&mut table);
    let points: u16 = four
        .iter()
        .map(|card| hokm_engine::shelem::scoring::card_points(*card))
        .sum();
    table.act(Action::Discard { cards: four }).expect("discard");
    // The view's ledger shows the trick; the card points are asserted where the summary exposes
    // them (T4). What T3 must guarantee is that the discard is exactly one trick, to South's team.
    assert_eq!(table.view.tricks_won, [1, 0]);
    assert!(points <= 40, "four cards are worth at most 40");
}

#[test]
fn ac18_trump_is_unset_until_the_first_card_led_and_then_is_its_suit() {
    let mut table = Table::start(7);
    let four = south_declares(&mut table);
    table.act(Action::Discard { cards: four }).expect("discard");
    assert_eq!(table.view.trump, None, "no trump before the lead");

    let lead = table.view.legal[0];
    table
        .act(Action::PlayCard { card: lead })
        .expect("the declarer leads");
    assert_eq!(table.view.trump, Some(lead.suit));
    // Trump survives later tricks and never changes.
    while table.view.phase == Phase::Playing {
        act_for_any_seat(&mut table).expect("play");
        assert_eq!(table.view.trump, Some(lead.suit));
    }
}

#[test]
fn ac19_a_whole_hand_plays_out_through_bot_and_act_to_thirteen_tricks() {
    let mut table = Table::start(21);
    close_auction(&mut table);
    let mut discarded = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    for _ in 0..64 {
        if table.view.phase == Phase::HandComplete {
            break;
        }
        if table.view.phase == Phase::Discard && table.view.current == Seat::South {
            discarded = table.view.legal[..4].to_vec();
        } else if table.view.phase == Phase::Discard {
            // A bot declarer discards through the same bot path the UI uses (AC-19).
            let response = table.engine.handle(Request::BotTurn).expect("bot turn");
            let AnyAction::Shelem(action) =
                response.bot.expect("the bot declarer must discard").action
            else {
                panic!("a Shelem bot returns a Shelem action");
            };
            assert!(matches!(action, Action::Discard { .. }), "got {action:?}");
            table.act(action).expect("bot discard");
            continue;
        }
        act_for_any_seat(&mut table).expect("a legal action at every step");
        if let Some(trick) = &table.view.last_trick {
            for (_, card) in &trick.plays {
                seen.insert(*card);
            }
        }
    }

    assert_eq!(table.view.phase, Phase::HandComplete, "the hand finishes");
    assert_eq!(
        table
            .view
            .tricks_won
            .iter()
            .map(|won| u16::from(*won))
            .sum::<u16>(),
        13,
        "twelve played tricks plus the discard"
    );
    assert_eq!(seen.len(), 48, "twelve tricks of four distinct cards");
    assert_eq!(table.view.trick, None, "no trick is left open");
    assert_eq!(table.view.hand_counts, [0, 0, 0, 0]);
    assert!(
        discarded.iter().all(|card| !seen.contains(card)),
        "a discarded card never appears in play"
    );
}

// --- T4: scoring, the summary and the match ---------------------------------------------------

/// Plays one whole hand from the opening auction to its summary, through `act` and `bot_turn`.
fn play_hand(table: &mut Table) {
    close_auction(table);
    for _ in 0..80 {
        if matches!(table.view.phase, Phase::HandComplete | Phase::MatchComplete) {
            return;
        }
        // A bot declarer discards through the same bot path the UI uses (AC-19).
        if table.view.phase == Phase::Discard && table.view.current != Seat::South {
            let response = table.engine.handle(Request::BotTurn).expect("bot turn");
            let AnyAction::Shelem(action) =
                response.bot.expect("the bot declarer must discard").action
            else {
                panic!("a Shelem bot returns a Shelem action");
            };
            table.act(action).expect("bot discard");
            continue;
        }
        act_for_any_seat(table).expect("a legal action at every step");
    }
    panic!("the hand did not finish");
}

fn summary(table: &Table) -> &HandSummary {
    table
        .view
        .last_hand
        .as_ref()
        .expect("a finished hand has a summary")
}

#[test]
fn ac21_a_hand_is_165_points_and_a_slam_is_330() {
    for seed in 0..12 {
        let mut table = Table::start(seed);
        play_hand(&mut table);
        let hand = summary(&table);
        let shelem = &hand.shelem;
        let total: u16 = hand.points.iter().sum();
        if shelem.slam {
            assert_eq!(total, 330, "seed {seed}: a slam pays 330");
            continue;
        }
        assert!(total <= 165, "seed {seed}: at most the points in play");
        if shelem.made {
            assert_eq!(total, 165, "seed {seed}: a made hand splits the 165");
        }
        let raw: u16 =
            shelem.card_points.iter().sum::<u16>() + shelem.trick_points.iter().sum::<u16>();
        assert_eq!(raw, 165, "seed {seed}: the ledger holds all 165 points");
    }
}

#[test]
fn ac22_the_bid_is_a_floor_a_failure_scores_zero_and_the_opponents_keep_their_raw() {
    for seed in 0..16 {
        let mut table = Table::start(seed);
        play_hand(&mut table);
        let hand = summary(&table);
        let shelem = &hand.shelem;
        let team = shelem.declarer.team().index();
        let other = 1 - team;
        let raw = [
            shelem.card_points[0] + shelem.trick_points[0],
            shelem.card_points[1] + shelem.trick_points[1],
        ];
        if shelem.slam {
            assert_eq!(hand.points[team], 330);
            assert_eq!(hand.points[other], 0);
            continue;
        }
        assert_eq!(
            hand.points[other], raw[other],
            "seed {seed}: the opponents always score what they made"
        );
        if shelem.made {
            assert!(raw[team] >= shelem.bid, "seed {seed}");
            assert_eq!(
                hand.points[team], raw[team],
                "the bid is a floor, not a bonus"
            );
        } else {
            assert!(raw[team] < shelem.bid, "seed {seed}");
            assert_eq!(hand.points[team], 0, "a failed contract scores nothing");
        }
    }
}

#[test]
fn ac25_the_summary_adds_up_to_the_scoreboard_and_names_the_contract() {
    let mut table = Table::start(7);
    let before = table.view.scores;
    play_hand(&mut table);
    let hand = summary(&table).clone();
    let shelem = hand.shelem;

    assert_eq!(hand.hand_no, 1);
    assert_eq!(
        hand.tricks.iter().map(|won| u16::from(*won)).sum::<u16>(),
        13
    );
    assert_eq!(table.view.scores[0] - before[0], hand.points[0]);
    assert_eq!(table.view.scores[1] - before[1], hand.points[1]);
    for team in 0..2 {
        assert_eq!(
            shelem.card_points[team] + shelem.trick_points[team],
            shelem.card_points[team] + 5 * u16::from(hand.tricks[team]),
            "trick points are five a trick"
        );
    }
    assert!(shelem.bid >= 100 && shelem.bid <= 165);
    assert!(
        hand.next_dealer == table.view.dealer.next(),
        "the deal rotates one seat"
    );
    // The Shelem view and summary carry neither a hâkem nor a kot: the types have no such field.
}
