//! Bidel state machine (plan D1, D3): the deal, the atomic four-way pass and the hand's play.
//!
//! T2 ends the hand at `HandComplete` with nothing scored: the scores, the moon and the 100-point
//! match are T3. `MatchComplete` stays unreachable until then.

use std::collections::BTreeSet;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::api::{Action, BotTurn, CompletedTrick, Difficulty, EngineError, Phase, TrickView};
use crate::bidel::deal::{self, Hands};
use crate::bidel::{passing, play};
use crate::core::card::{Card, Rank, Suit};
use crate::core::seat::{Seat, SEATS};
use crate::core::trick::Trick;
use crate::rng::Rng;

/// Tricks in a hand: thirteen, one per card (AC-10).
pub(super) const TRICKS_IN_HAND: usize = 13;

/// One Bidel match: the per-hand state plus the protocol counter (plan D2, D3).
#[derive(Debug)]
pub struct GameState {
    pub(super) seed: u64,
    pub(super) difficulty: Difficulty,
    pub(super) seq: u32,
    pub(super) phase: Phase,
    pub(super) hand_no: u16,
    pub(super) dealer: Seat,
    /// During `Passing`, the lowest-numbered seat that has not chosen yet (plan D3); in `Playing`,
    /// the seat holding 2♣, which leads the first trick (AC-5).
    pub(super) current: Seat,
    pub(super) hands: Hands,
    /// Each seat's three cards this hand, `None` until it chooses. Nothing moves until all four are
    /// filled, which is what makes the exchange atomic (AC-4).
    pub(super) passes: [Option<[Card; 3]>; SEATS],
    /// Penalty points per seat, indexed by `Seat as usize`. Zero until scoring exists (T3).
    pub(super) penalties: [u16; SEATS],
    /// The four cards on the table, in play order; `core::trick` owns the format and the winner.
    pub(super) trick: Trick,
    /// Every completed trick of this hand, in play order — what T3 scores and what the board shows as
    /// the last trick. Public information, so a view may carry it.
    pub(super) tricks: Vec<CompletedTrick>,
    /// True once a heart has left a hand on a trick led in another suit; until then a heart may not
    /// be led (AC-8).
    pub(super) hearts_broken: bool,
}

impl GameState {
    /// Starts a match at its first deal: the dealer is seeded, so a seed replays the same match
    /// (AC-2), and the pass opens to the lowest seat (plan D3).
    pub fn new_match(seed: Option<u64>, difficulty: Difficulty) -> Self {
        let seed = seed.unwrap_or_else(seed_from_clock);
        let dealer = Seat::ALL[Rng::new(seed).below(Seat::ALL.len() as u64) as usize];
        let hand_no = 1;
        // Hand 1 is a passing hand; a hand with no pass starts in `Playing` with 2♣ on lead (AC-3).
        let phase = if passing::direction(hand_no).is_some() {
            Phase::Passing
        } else {
            Phase::Playing
        };
        let mut state = Self {
            seed,
            difficulty,
            seq: 0,
            phase,
            hand_no,
            dealer,
            // `Seat::ALL[0]` is South: the lowest-numbered seat, and nobody has chosen at the deal.
            current: Seat::ALL[0],
            hands: deal::deal(seed, hand_no, dealer),
            passes: [None; SEATS],
            penalties: [0; SEATS],
            trick: Trick::new(),
            tricks: Vec::new(),
            hearts_broken: false,
        };
        if phase == Phase::Playing {
            state.current = state.leader();
        }
        state
    }

    /// The match seed: bot decisions derive their stream from it, so a match replays exactly.
    pub fn seed(&self) -> u64 {
        self.seed
    }

    /// Applies one action. Every check runs before any mutation, so `Err` leaves the state alone
    /// (plan D2); the refused action's `seq` stays current and the board does not move.
    pub fn act(&mut self, seq: u32, action: Action) -> Result<(), EngineError> {
        if seq != self.seq {
            return Err(EngineError::StaleSeq);
        }
        match action {
            Action::PassCards { cards } => self.pass_cards(cards)?,
            Action::PlayCard { card } => self.play_card(card)?,
            // Hokm's call, Shelem's auction and the between-hands action belong to the other games.
            Action::CallTrump { .. }
            | Action::Bid { .. }
            | Action::Pass
            | Action::Discard { .. }
            | Action::BeginNextHand => return Err(EngineError::WrongPhase),
        }
        self.seq = self.seq.wrapping_add(1);
        Ok(())
    }

    /// Holds one seat's three cards; the fourth completes the exchange (plan D3, AC-4).
    ///
    /// The acting seat is `current`, the lowest seat that has not chosen, so the four passes arrive
    /// one at a time on the wire but move as one.
    fn pass_cards(&mut self, cards: [Card; 3]) -> Result<(), EngineError> {
        if self.phase != Phase::Passing {
            return Err(EngineError::WrongPhase);
        }
        let seat = self.current;
        // A seat gets one pass a hand: a repeat would overwrite a choice the other seats were already
        // promised. The phase is right and the cards may be legal, so the refusal is the card action
        // error — the closest existing variant — rather than a phase error.
        if self.passes[seat as usize].is_some() {
            return Err(EngineError::IllegalCard);
        }
        let distinct: BTreeSet<Card> = cards.iter().copied().collect();
        let hand = &self.hands[seat as usize];
        if distinct.len() != cards.len() || cards.iter().any(|card| !hand.contains(card)) {
            return Err(EngineError::IllegalCard);
        }
        self.passes[seat as usize] = Some(cards);

        if let Some(next) = self.next_unchosen() {
            self.current = next;
        } else {
            self.rotate();
        }
        Ok(())
    }

    /// The lowest-numbered seat still owing its pass; `None` once all four have chosen (plan D3).
    fn next_unchosen(&self) -> Option<Seat> {
        Seat::ALL
            .into_iter()
            .find(|seat| self.passes[*seat as usize].is_none())
    }

    /// Moves the twelve chosen cards in one step and hands the lead to 2♣ (AC-4, AC-5).
    fn rotate(&mut self) {
        let Some(direction) = passing::direction(self.hand_no) else {
            // A hand with no pass never opens `Passing`; if one somehow did, there is nothing to move
            // and the hand can still be played.
            self.phase = Phase::Playing;
            self.current = self.leader();
            return;
        };
        debug_assert!(
            self.passes.iter().all(Option::is_some),
            "the exchange runs only once all four have chosen"
        );
        let passes = std::mem::take(&mut self.passes);
        // Out first, in second: if a seat's incoming cards were appended while another seat had not
        // given yet, a card could be moved twice in one exchange (AC-4).
        for (index, choice) in passes.iter().enumerate() {
            let Some(cards) = choice else { continue };
            for card in cards {
                if let Some(position) = self.hands[index].iter().position(|held| held == card) {
                    self.hands[index].remove(position);
                }
            }
        }
        for (index, choice) in passes.iter().enumerate() {
            let Some(cards) = choice else { continue };
            let receiver = direction.target(Seat::ALL[index]);
            self.hands[receiver as usize].extend(cards);
        }
        self.phase = Phase::Playing;
        self.current = self.leader();
    }

    /// The seat holding 2♣, which leads the first trick (AC-5). Every card is dealt, so one seat
    /// always holds it; the fallback keeps a broken deal from panicking a live match.
    fn leader(&self) -> Seat {
        Seat::ALL
            .into_iter()
            .find(|seat| self.hands[*seat as usize].contains(&Card::new(Rank::Two, Suit::Clubs)))
            .unwrap_or(Seat::South)
    }

    // --- play (T2) ---------------------------------------------------------------------------

    /// One card on the table. The seat is `current` — the wire never names one — so a play out of
    /// turn cannot be expressed; every other seat is offered an empty legal list instead.
    ///
    /// Refusals, all of them before any mutation: a play outside `Playing` is `WrongPhase`; a card
    /// outside `play::legal` is `IllegalCard`, which covers both a card the seat does not hold and an
    /// illegal one, because `legal` is built from the seat's own hand (the same two refusals Shelem's
    /// play makes).
    fn play_card(&mut self, card: Card) -> Result<(), EngineError> {
        if self.phase != Phase::Playing {
            return Err(EngineError::WrongPhase);
        }
        let seat = self.current;
        if !play::legal(self, seat).contains(&card) {
            return Err(EngineError::IllegalCard);
        }

        // A heart leaving a hand on a trick led in another suit breaks hearts for the rest of the
        // hand (AC-8). That includes a heart forced out on the first trick, when nothing else is
        // legal: the trick there was led in clubs, so the same test covers it.
        if card.suit == Suit::Hearts && self.trick.led_suit().is_some_and(|led| led != Suit::Hearts)
        {
            self.hearts_broken = true;
        }
        if let Some(index) = self.hands[seat as usize]
            .iter()
            .position(|held| *held == card)
        {
            self.hands[seat as usize].remove(index);
        }
        self.trick.play(seat, card);

        if self.trick.plays().len() == SEATS {
            self.close_trick();
        } else {
            self.current = seat.next();
        }
        Ok(())
    }

    /// The highest card of the led suit takes the trick — `core::trick` with `trump = None` (AC-9,
    /// plan D1) — and leads the next one. The cards are kept for scoring.
    fn close_trick(&mut self) {
        // Four cards are on the table, so a winner exists; the early return keeps this total.
        let Some(winner) = self.trick.winner(None) else {
            return;
        };
        self.tricks.push(CompletedTrick {
            plays: self
                .trick
                .plays()
                .iter()
                .map(|played| (played.seat, played.card))
                .collect(),
            winner,
        });
        self.trick = Trick::new();
        self.current = winner;

        if self.tricks.len() == TRICKS_IN_HAND {
            // T3 scores the hand from `tricks` here and applies the four penalties; this task ends
            // the hand with the ledger untouched, so nothing is scored twice.
            self.phase = Phase::HandComplete;
        }
    }

    /// The first trick, for as long as none has been completed: where AC-5's forced lead and AC-7's
    /// ban apply. They are the same trick, so one flag serves both.
    pub(super) fn first_trick(&self) -> bool {
        self.tricks.is_empty()
    }

    /// The trick in progress, with the leader and led suit `core` already knows.
    pub(super) fn trick_view(&self) -> Option<TrickView> {
        Some(TrickView {
            led_by: self.trick.led_by()?,
            led_suit: self.trick.led_suit()?,
            plays: self
                .trick
                .plays()
                .iter()
                .map(|played| (played.seat, played.card))
                .collect(),
        })
    }

    /// One decision for the seat on turn: its pass (T1), or the first legal card (T2). The level's
    /// risk estimator is T7, so until then the cheapest legal card is as good as another — and legal
    /// by construction, because `play::legal` produced the list.
    pub fn bot_turn(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        let view = self.view(seat);
        if view.current != seat {
            return None;
        }
        let action = match view.phase {
            Phase::Passing => Action::PassCards {
                cards: self.hands[seat as usize].get(..3)?.try_into().ok()?,
            },
            Phase::Playing => Action::PlayCard {
                card: *view.legal.first()?,
            },
            _ => return None,
        };
        Some(BotTurn {
            seat,
            action,
            think_ms: crate::api::think_ms(self.seed, view.seq, seat),
            level,
        })
    }
}

/// Seed when the client passes `None` (plan D4): the clock decides the dealer for this match.
fn seed_from_clock() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_nanos() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Passes the first three cards of whichever seat is on turn.
    fn pass_current(state: &mut GameState) -> [Card; 3] {
        let cards: [Card; 3] = state.hands[state.current as usize][..3]
            .try_into()
            .expect("a hand holds thirteen cards while passing");
        state
            .act(state.seq, Action::PassCards { cards })
            .expect("a legal pass");
        cards
    }

    fn pass_all(state: &mut GameState) -> [[Card; 3]; SEATS] {
        let mut given = [[Card::new(Rank::Two, Suit::Clubs); 3]; SEATS];
        for _ in 0..SEATS {
            let seat = state.current;
            let cards = pass_current(state);
            given[seat as usize] = cards;
        }
        given
    }

    #[test]
    fn ac2_the_same_seed_deals_the_same_hands() {
        let a = GameState::new_match(Some(7), Difficulty::Normal);
        let b = GameState::new_match(Some(7), Difficulty::Normal);
        assert_eq!(a.hands, b.hands);
        assert_eq!(a.dealer, b.dealer);
        assert_ne!(
            GameState::new_match(Some(8), Difficulty::Normal).hands,
            a.hands
        );
    }

    #[test]
    fn ac4_no_card_moves_until_the_fourth_pass_and_then_exactly_twelve_do() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let before = state.hands.clone();
        for _ in 0..SEATS - 1 {
            pass_current(&mut state);
            assert_eq!(
                state.phase,
                Phase::Passing,
                "three passes do not move cards"
            );
            assert_eq!(state.hands, before, "the exchange is atomic (AC-4)");
        }
        pass_current(&mut state);

        assert_eq!(state.phase, Phase::Playing);
        assert_eq!(
            state.hands.iter().map(Vec::len).collect::<Vec<_>>(),
            [13, 13, 13, 13]
        );
        let moved = before
            .iter()
            .enumerate()
            .map(|(seat, hand)| {
                hand.iter()
                    .filter(|card| !state.hands[seat].contains(card))
                    .count()
            })
            .sum::<usize>();
        assert_eq!(moved, 12, "every seat gave three and received three");
    }

    #[test]
    fn ac3_hand_one_gives_each_seat_the_three_cards_of_the_seat_on_its_left() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let before = state.hands.clone();
        let given = pass_all(&mut state);

        for giver in 0..SEATS {
            let seat = Seat::ALL[giver];
            // Hand 1 passes right, so the giver's three land in `seat.next()` (AC-3).
            let receiver = seat.next();
            let received = &state.hands[receiver as usize];
            for card in given[giver] {
                assert!(
                    !before[receiver as usize].contains(&card),
                    "{card} was the receiver's card already"
                );
                assert!(
                    received.contains(&card),
                    "{}'s {card} is not in its right-hand seat's hand",
                    seat
                );
            }
            for card in &before[giver] {
                if !given[giver].contains(card) {
                    assert!(state.hands[giver].contains(card), "{} kept {card}", seat);
                }
            }
            assert!(
                given[giver]
                    .iter()
                    .all(|card| !state.hands[giver].contains(card)),
                "{} does not get back the cards it gave",
                seat
            );
        }
    }

    #[test]
    fn the_current_seat_is_the_lowest_numbered_seat_that_has_not_chosen() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        assert_eq!(state.current, Seat::South);
        pass_current(&mut state);
        assert_eq!(state.current, Seat::East);
        pass_current(&mut state);
        assert_eq!(state.current, Seat::North);
        pass_current(&mut state);
        assert_eq!(state.current, Seat::West);
        pass_current(&mut state);
        assert_eq!(state.phase, Phase::Playing);
    }

    #[test]
    fn ac4_a_seat_cannot_pass_twice() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let cards = pass_current(&mut state);
        let seq = state.seq;
        // The engine never puts a seat that has chosen back on turn; the guard below is what keeps
        // a repeated action from overwriting its choice, so the test reaches it directly.
        let seat = Seat::South;
        state.current = seat;
        assert_eq!(
            state.act(seq, Action::PassCards { cards }),
            Err(EngineError::IllegalCard)
        );
        assert_eq!(state.seq, seq, "a refused action leaves the state alone");
        assert_eq!(state.passes[seat as usize], Some(cards));
    }

    #[test]
    fn ac4_a_card_the_seat_does_not_hold_is_refused() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let seq = state.seq;
        let foreign = state.hands[Seat::East as usize][0];
        let mut cards: [Card; 3] = state.hands[Seat::South as usize][..3]
            .try_into()
            .expect("three cards");
        cards[0] = foreign;
        assert_eq!(
            state.act(seq, Action::PassCards { cards }),
            Err(EngineError::IllegalCard)
        );
        assert_eq!(state.phase, Phase::Passing);
        assert_eq!(
            state.current,
            Seat::South,
            "the refused seat is still on turn"
        );
        assert_eq!(state.seq, seq);
    }

    #[test]
    fn ac4_a_triple_with_a_repeated_card_is_refused() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let seq = state.seq;
        let card = state.hands[Seat::South as usize][0];
        assert_eq!(
            state.act(seq, Action::PassCards { cards: [card; 3] }),
            Err(EngineError::IllegalCard)
        );
        assert_eq!(state.seq, seq);
    }

    #[test]
    fn a_play_while_passing_and_a_pass_after_the_exchange_are_wrong_phase() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let seq = state.seq;
        let card = state.hands[Seat::South as usize][0];
        assert_eq!(
            state.act(seq, Action::PlayCard { card }),
            Err(EngineError::WrongPhase),
            "no card is played before the exchange"
        );
        pass_all(&mut state);
        let seq = state.seq;
        let cards: [Card; 3] = state.hands[Seat::South as usize][..3]
            .try_into()
            .expect("three cards");
        assert_eq!(
            state.act(seq, Action::PassCards { cards }),
            Err(EngineError::WrongPhase),
            "the exchange happens once, before play"
        );
        assert_eq!(state.phase, Phase::Playing);
    }

    #[test]
    fn a_card_the_seat_does_not_hold_and_a_seat_out_of_turn_are_refused() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        pass_all(&mut state);
        let seat = state.current;
        let other = if seat == Seat::South {
            Seat::East
        } else {
            Seat::South
        };
        let seq = state.seq;
        assert_eq!(
            state.act(
                seq,
                Action::PlayCard {
                    card: state.hands[other as usize][0],
                }
            ),
            Err(EngineError::IllegalCard),
            "another seat's card is not in this seat's hand"
        );
        assert_eq!(state.seq, seq, "a refused play leaves the state alone");
        assert_eq!(state.phase, Phase::Playing);

        // The wire names no seat — the actor is `current` — so a play out of turn cannot be sent at
        // all. The guard is that every other seat is offered nothing to play, in the engine and on
        // the wire, so no board can put a card in front of the wrong seat.
        for other in Seat::ALL.into_iter().filter(|other| *other != seat) {
            assert!(
                play::legal(&state, other).is_empty(),
                "{other} is not on turn"
            );
            assert!(
                state.view(other).legal.is_empty(),
                "{other}'s view offers nothing"
            );
        }
    }

    #[test]
    fn ac5_after_the_fourth_pass_playing_begins_with_two_of_clubs_on_lead() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        pass_all(&mut state);
        assert_eq!(state.phase, Phase::Playing);
        let two_of_clubs = Card::new(Rank::Two, Suit::Clubs);
        assert!(
            state.hands[state.current as usize].contains(&two_of_clubs),
            "the leader holds 2♣"
        );
        let holders = (0..SEATS)
            .filter(|seat| state.hands[*seat].contains(&two_of_clubs))
            .count();
        assert_eq!(holders, 1, "exactly one seat holds 2♣");
    }

    #[test]
    fn the_view_carries_the_bidel_fields_for_the_asking_seat_only() {
        let state = GameState::new_match(Some(7), Difficulty::Normal);
        let south = state.view(Seat::South);
        assert_eq!(south.game, crate::api::Game::Bidel);
        assert_eq!(south.phase, Phase::Passing);
        assert_eq!(south.hand_no, 1);
        assert_eq!(south.dealer, state.dealer);
        assert_eq!(south.current, Seat::South);
        assert_eq!(south.you, Seat::South);
        assert_eq!(south.your_hand, state.hands[Seat::South as usize]);
        assert_eq!(south.legal, state.hands[Seat::South as usize]);
        assert_eq!(south.hand_counts, [13, 13, 13, 13]);
        assert_eq!(south.penalties, [0; 4]);
        assert_eq!(south.scores, [0, 0]);
        assert_eq!(south.target, crate::BIDEL_MATCH_TARGET);
        assert_eq!(south.target, 100);
        assert_eq!(south.hakem, None);
        assert_eq!(south.trump, None);
        assert_eq!(south.auction, None);

        let north = state.view(Seat::North);
        assert_eq!(north.your_hand, state.hands[Seat::North as usize]);
        assert!(north.legal.is_empty(), "only the seat on turn may act");
        assert_ne!(north.your_hand, south.your_hand);
    }

    #[test]
    fn the_view_carries_the_table_so_the_board_derives_no_rule() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        pass_all(&mut state);
        let leader = state.current;
        let view = state.view(leader);
        let two_of_clubs = Card::new(Rank::Two, Suit::Clubs);
        assert_eq!(
            view.legal,
            [two_of_clubs],
            "the view offers 2♣ and nothing else"
        );
        assert_eq!(view.trick, None, "no card is on the table yet");
        assert_eq!(view.last_trick, None);
        assert!(view.first_trick, "the ban is on, and the board can say so");
        assert!(!view.hearts_broken);

        state
            .act(state.seq, Action::PlayCard { card: two_of_clubs })
            .expect("2♣ leads");
        let view = state.view(leader);
        let trick = view.trick.expect("the lead is on the table");
        assert_eq!(trick.led_by, leader);
        assert_eq!(trick.led_suit, Suit::Clubs);
        assert_eq!(trick.plays, [(leader, two_of_clubs)], "who played what");
        assert!(
            view.legal.is_empty(),
            "the seat that just played is not on turn"
        );

        let next = state.current;
        let view = state.view(next);
        assert!(!view.legal.is_empty(), "the next seat is offered its cards");
        assert_eq!(view.trick.expect("the same trick").plays.len(), 1);

        for _ in 0..SEATS - 1 {
            let card = state.view(state.current).legal[0];
            state
                .act(state.seq, Action::PlayCard { card })
                .expect("a legal card");
        }
        let view = state.view(next);
        let last = view.last_trick.expect("the completed trick is kept");
        assert_eq!(last.plays.len(), SEATS);
        assert!(!view.first_trick, "the ban is over after the first trick");
    }
}
