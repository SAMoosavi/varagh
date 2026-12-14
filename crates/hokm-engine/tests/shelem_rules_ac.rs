//! Shelem rule tests named by acceptance criterion (plan D9, T2): AC-5 (deal), AC-8…AC-13 (the
//! auction, including the forced opening bid), over the real `Engine` the app talks to.

use hokm_engine::api::{Action, Bid, Difficulty, Engine, EngineError, MatchView, Phase, Request};

/// The engine plus its latest view: the auction's actor is always the engine's current seat, so a
/// test only says what that seat does (plan D2).
struct Table {
    engine: Engine,
    view: MatchView,
}

impl Table {
    fn start(seed: u64) -> Self {
        let mut engine = Engine::default();
        let view = engine
            .handle(Request::StartMatch {
                game: hokm_engine::api::Game::Shelem,
                seed: Some(seed),
                difficulty: Difficulty::Normal,
            })
            .expect("a Shelem match starts")
            .view;
        Self { engine, view }
    }

    fn act(&mut self, action: Action) -> Result<MatchView, EngineError> {
        let response = self.engine.handle(Request::Act {
            seq: self.view.seq,
            action,
        })?;
        self.view = response.view.clone();
        Ok(response.view)
    }

    fn bid(&mut self, amount: u16) -> Result<MatchView, EngineError> {
        self.act(Action::Bid { amount })
    }

    fn pass(&mut self) -> Result<MatchView, EngineError> {
        self.act(Action::Pass)
    }

    fn auction(&self) -> &hokm_engine::api::AuctionView {
        self.view
            .auction
            .as_ref()
            .expect("Shelem always has an auction")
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
