//! Bidel state machine (plan D1, D3, D5): the deal, the atomic four-way pass, the hand's play, and
//! the scoring that ends a hand and a match.
//!
//! At the thirteenth trick the hand is scored into the four per-seat totals, its summary is filled,
//! and the match ends in the same answer when a total reaches the target (AC-10…AC-13).

use std::collections::BTreeSet;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::api::{
    BidelHand, BotTurn, CompletedTrick, Difficulty, EngineError, HandSummary, Phase, TrickView,
};
use crate::bidel::deal::{self, Hands};
use crate::bidel::{passing, play, scoring};
use crate::core::card::{Card, Rank, Suit};
use crate::core::seat::{Seat, SEATS};
use crate::core::trick::Trick;
use crate::rng::Rng;

/// Tricks in a hand: thirteen, one per card (AC-10).
pub(super) const TRICKS_IN_HAND: usize = 13;

/// One Bidel move, tagged by its type (plan D1, T4a): the seat on turn is derived from state.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    PassCards { cards: [Card; 3] },
    PlayCard { card: Card },
    BeginNextHand,
}

impl From<Action> for crate::api::Action {
    fn from(action: Action) -> Self {
        match action {
            Action::PassCards { cards } => Self::PassCards { cards },
            Action::PlayCard { card } => Self::PlayCard { card },
            Action::BeginNextHand => Self::BeginNextHand,
        }
    }
}

impl TryFrom<crate::api::Action> for Action {
    type Error = EngineError;

    fn try_from(action: crate::api::Action) -> Result<Self, Self::Error> {
        match action {
            crate::api::Action::PassCards { cards } => Ok(Self::PassCards { cards }),
            crate::api::Action::PlayCard { card } => Ok(Self::PlayCard { card }),
            crate::api::Action::BeginNextHand => Ok(Self::BeginNextHand),
            // Hokm's call, Shelem's auction and pass are not Bidel actions.
            _ => Err(EngineError::WrongPhase),
        }
    }
}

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
    /// Penalty points per seat, indexed by `Seat as usize`: cumulative over the match (AC-12).
    pub(super) penalties: [u16; SEATS],
    /// The four cards on the table, in play order; `core::trick` owns the format and the winner.
    pub(super) trick: Trick,
    /// Every completed trick of this hand, in play order — what scoring reads and what the board
    /// shows as the last trick. Public information, so a view may carry it.
    pub(super) tricks: Vec<CompletedTrick>,
    /// True once a heart has left a hand on a trick led in another suit; until then a heart may not
    /// be led (AC-8).
    pub(super) hearts_broken: bool,
    /// The finished hand's row once `HandComplete` (AC-10, AC-11); `None` while a hand is live.
    pub(super) last_hand: Option<HandSummary>,
    /// The match winner by seat once `MatchComplete`; `None` while the match runs or when the
    /// final-hand tie-break cannot separate two seats — a drawn match (AC-13).
    pub(super) winner: Option<Seat>,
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
            last_hand: None,
            winner: None,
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
            Action::BeginNextHand => self.begin_next_hand()?,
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
            self.finish_hand();
        }
    }

    /// Scores the finished hand into the four totals, fills its summary and ends the match when a
    /// total has reached the target (AC-10…AC-13, plan D5). The dealer rotates one seat whatever the
    /// result, so `last_hand.next_dealer` can name who deals next even when the match is over.
    fn finish_hand(&mut self) {
        let (hand, moon) = scoring::score(&self.tricks);
        for (total, gained) in self.penalties.iter_mut().zip(hand) {
            *total = total.saturating_add(gained);
        }
        self.last_hand = Some(HandSummary {
            hand_no: self.hand_no,
            // No teams and no tricks to divide: Bidel's row is `bidel` (plan D2).
            tricks: [0, 0],
            points: [0, 0],
            kot: None,
            next_hakem: None,
            next_dealer: self.dealer.next(),
            shelem: None,
            bidel: Some(BidelHand {
                penalty: hand,
                moon,
            }),
        });
        self.winner = scoring::match_winner(self.penalties, hand, crate::bidel::MATCH_TARGET);
        self.phase = if self
            .penalties
            .iter()
            .any(|points| *points >= crate::bidel::MATCH_TARGET)
        {
            Phase::MatchComplete
        } else {
            Phase::HandComplete
        };
    }

    /// Deals the next hand from the same match seed with the dealer one seat on (plan D5): a passing
    /// hand opens in `Passing` at the lowest seat, a no-pass hand in `Playing` with 2♣ on lead
    /// (AC-3, AC-5). The four totals carry over; the hand's tables reset.
    fn begin_next_hand(&mut self) -> Result<(), EngineError> {
        if self.phase != Phase::HandComplete {
            return Err(EngineError::WrongPhase);
        }
        self.dealer = self.dealer.next();
        self.hand_no = self.hand_no.saturating_add(1);
        self.hands = deal::deal(self.seed, self.hand_no, self.dealer);
        self.passes = [None; SEATS];
        self.trick = Trick::new();
        self.tricks.clear();
        self.hearts_broken = false;
        self.phase = if passing::direction(self.hand_no).is_some() {
            Phase::Passing
        } else {
            Phase::Playing
        };
        self.current = if self.phase == Phase::Passing {
            Seat::ALL[0]
        } else {
            self.leader()
        };
        Ok(())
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

    /// Everything a Bidel policy may see: its own hand and the public table (AC-15). The three other
    /// hands have no field here, so a policy cannot read one even deliberately.
    pub fn observe(&self, seat: Seat) -> crate::bot::bidel::Observation<'_> {
        crate::bot::bidel::Observation {
            seat,
            hand: &self.hands[seat as usize],
            tricks: &self.tricks,
            trick: self.trick_view(),
        }
    }

    /// One Bidel decision for the seat on turn: its three cards while passing, or its card in play,
    /// through the level's policy (plan D6, AC-15). The policy answers from the seat's own hand and
    /// `play::legal`, so it cannot offer a card the engine would refuse.
    pub fn bot_turn(&self, seat: Seat, level: Difficulty) -> Option<BotTurn> {
        let view = self.view(seat);
        if view.current != seat {
            return None;
        }
        let observation = self.observe(seat);
        let policy = crate::bot::bidel::for_level(level);
        // Derived from `(seed, seq, seat)`, never advanced: polling twice returns the same move.
        let mut rng = Rng::derive(self.seed, view.seq, seat);
        let action = match view.phase {
            Phase::Passing => Action::PassCards {
                cards: policy.pass(&observation, &mut rng),
            },
            Phase::Playing => Action::PlayCard {
                card: policy.play(&observation, &view.legal, &mut rng),
            },
            _ => return None,
        };
        Some(BotTurn {
            seat,
            action: action.into(),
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
        assert_eq!(south.target, crate::bidel::MATCH_TARGET);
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

    /// Plays the rest of the hand out through `bot_turn`, the same path the board uses.
    fn play_hand(state: &mut GameState) {
        while matches!(state.phase, Phase::Passing | Phase::Playing) {
            let turn = state
                .bot_turn(state.current, Difficulty::Normal)
                .expect("every seat has a legal action");
            let action = Action::try_from(turn.action).expect("a Bidel action");
            state.act(state.seq, action).expect("a legal action");
        }
    }

    fn begin_next(state: &mut GameState) {
        state
            .act(state.seq, Action::BeginNextHand)
            .expect("the next hand starts");
    }

    /// A set of completed tricks from `(winner, cards)` rows; who played a card is irrelevant to
    /// scoring, so the plays name South. Empty tricks can be omitted: scoring only reads the cards.
    fn tricks(rows: &[(Seat, &[Card])]) -> Vec<CompletedTrick> {
        rows.iter()
            .map(|(winner, cards)| CompletedTrick {
                plays: cards.iter().map(|card| (Seat::South, *card)).collect(),
                winner: *winner,
            })
            .collect()
    }

    fn hearts() -> Vec<Card> {
        Rank::ALL
            .iter()
            .map(|rank| Card::new(*rank, Suit::Hearts))
            .collect()
    }

    #[test]
    fn ac10_a_hands_four_scores_sum_to_26_over_fifty_seeds() {
        for seed in 0..50u64 {
            let mut state = GameState::new_match(Some(seed), Difficulty::Normal);
            play_hand(&mut state);
            assert_eq!(state.phase, Phase::HandComplete, "seed {seed}: 26 < 100");
            let row = state
                .last_hand
                .as_ref()
                .and_then(|hand| hand.bidel)
                .expect("the hand is scored");
            let total: u16 = state.penalties.iter().sum();
            match row.moon {
                // A moon moves the whole 26 into one seat's keeping and hands each of the other
                // three 26 (AC-11); without one the four scores are the 26 points on the table.
                Some(shooter) => {
                    assert_eq!(total, 78, "seed {seed}: a moon pays three seats 26");
                    assert_eq!(
                        state.penalties[shooter as usize], 0,
                        "seed {seed}: the shooter scores nothing"
                    );
                }
                None => assert_eq!(total, 26, "seed {seed}: thirteen hearts and Q♠"),
            }
            assert_eq!(state.penalties, row.penalty, "seed {seed}");
        }
    }

    #[test]
    fn ac11_the_moon_gives_the_three_others_26_and_the_summary_names_the_shooter() {
        let all_hearts = hearts();
        let queen = Card::new(Rank::Queen, Suit::Spades);
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        state.tricks = tricks(&[
            (Seat::West, &all_hearts[..12]),
            (Seat::West, &[all_hearts[12], queen]),
        ]);
        state.finish_hand();

        assert_eq!(
            state.penalties,
            [26, 26, 26, 0],
            "the shooter scores 0 and every other seat 26 (AC-11)"
        );
        let row = state
            .last_hand
            .as_ref()
            .and_then(|hand| hand.bidel)
            .expect("the hand is scored");
        assert_eq!(row.moon, Some(Seat::West), "the summary names the shooter");
        assert_eq!(row.penalty, [26, 26, 26, 0]);
        assert_eq!(state.phase, Phase::HandComplete);
    }

    #[test]
    fn ac13_a_total_of_exactly_100_ends_the_match_in_the_same_answer() {
        let all_hearts = hearts();
        let queen = Card::new(Rank::Queen, Suit::Spades);
        // The final hand is [1, 12, 13, 0]: South stops exactly on the target.
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        state.penalties = [99, 70, 80, 85];
        state.tricks = tricks(&[
            (Seat::South, &all_hearts[..1]),
            (Seat::East, &all_hearts[1..13]),
            (Seat::North, &[queen]),
        ]);
        state.finish_hand();
        assert_eq!(state.penalties, [100, 82, 93, 85]);
        assert_eq!(
            state.phase,
            Phase::MatchComplete,
            "reaching 100 ends the match; it need not pass it (AC-13)"
        );
        assert_eq!(state.winner, Some(Seat::East), "the fewest still wins");
    }

    #[test]
    fn ac12_totals_accumulate_across_two_hands() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        play_hand(&mut state);
        let first = state.penalties;
        begin_next(&mut state);
        play_hand(&mut state);
        let second = state
            .last_hand
            .as_ref()
            .and_then(|hand| hand.bidel)
            .expect("the second hand is scored")
            .penalty;
        assert_eq!(
            state.penalties,
            std::array::from_fn(|seat| first[seat] + second[seat]),
            "the four totals carry the first hand (AC-12)"
        );
        assert_eq!(state.phase, Phase::HandComplete);
    }

    #[test]
    fn ac13_the_match_ends_exactly_on_the_hand_that_reaches_100() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let mut hands = 0;
        loop {
            hands += 1;
            assert!(hands < 40, "the target is reached");
            assert!(
                state
                    .penalties
                    .iter()
                    .all(|points| *points < crate::bidel::MATCH_TARGET),
                "no hand starts once a total has reached the target"
            );
            play_hand(&mut state);
            let reached = state
                .penalties
                .iter()
                .any(|points| *points >= crate::bidel::MATCH_TARGET);
            assert_eq!(
                state.phase,
                if reached {
                    Phase::MatchComplete
                } else {
                    Phase::HandComplete
                },
                "the match ends in the same answer as the hand that reaches 100"
            );
            assert_eq!(
                state.last_hand.as_ref().map(|hand| hand.hand_no),
                Some(hands)
            );
            if reached {
                break;
            }
            begin_next(&mut state);
        }

        assert_eq!(
            state.act(state.seq, Action::BeginNextHand),
            Err(EngineError::WrongPhase),
            "no further hand starts (AC-13)"
        );
        let view = state.view(Seat::South);
        assert_eq!(
            view.penalties,
            state.penalties.map(|cost| -(cost as i16)),
            "the wire carries the score: the negation of each seat's penalty cost"
        );
        assert_eq!(view.bidel_winner, state.winner);
        let lowest = *state.penalties.iter().min().expect("four totals");
        let highest = *view.penalties.iter().max().expect("four scores");
        assert!(
            view.penalties.iter().all(|score| *score <= 0),
            "a score never rises above 0"
        );
        assert!(
            view.penalties.iter().any(|score| *score <= -100),
            "the hand that reaches -100 ends the match"
        );
        match state.winner {
            Some(winner) => {
                assert_eq!(state.penalties[winner as usize], lowest, "fewest wins");
                assert_eq!(
                    view.penalties[winner as usize], highest,
                    "the winner holds the score closest to 0"
                );
            }
            None => {
                let tied = state
                    .penalties
                    .iter()
                    .filter(|points| **points == lowest)
                    .count();
                assert!(tied > 1, "a draw needs the lowest total shared");
            }
        }
    }

    #[test]
    fn ac13_a_tied_total_is_broken_by_the_final_hand() {
        let all_hearts = hearts();
        let queen = Card::new(Rank::Queen, Suit::Spades);
        // South 5 hearts, East Q♠ + 8 hearts: the final hand is [5, 21, 0, 0].
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        state.penalties = [95, 79, 120, 130];
        state.tricks = tricks(&[
            (Seat::South, &all_hearts[..5]),
            (Seat::East, &all_hearts[5..13]),
            (Seat::East, &[queen]),
        ]);
        state.finish_hand();
        assert_eq!(state.penalties, [100, 100, 120, 130]);
        assert_eq!(state.phase, Phase::MatchComplete);
        assert_eq!(
            state.winner,
            Some(Seat::South),
            "the final hand's fewer penalties break a tie on the total"
        );
    }

    #[test]
    fn ac13_a_true_tie_on_total_and_final_hand_is_a_draw() {
        let all_hearts = hearts();
        let queen = Card::new(Rank::Queen, Suit::Spades);
        // South 5 hearts, East 5 hearts, North the rest: the final hand is [5, 5, 16, 0].
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        state.penalties = [95, 95, 120, 130];
        state.tricks = tricks(&[
            (Seat::South, &all_hearts[..5]),
            (Seat::East, &all_hearts[5..10]),
            (Seat::North, &all_hearts[10..13]),
            (Seat::North, &[queen]),
        ]);
        state.finish_hand();
        assert_eq!(state.penalties, [100, 100, 136, 130]);
        assert_eq!(
            state.winner, None,
            "equal totals and equal final-hand points: a draw (AC-13)"
        );
        assert_eq!(state.phase, Phase::MatchComplete);
        assert_eq!(
            state.view(Seat::South).bidel_winner,
            None,
            "the end screen can tell a draw from an unfinished match by the phase"
        );
    }

    #[test]
    fn ac3_begin_next_hand_rotates_the_dealer_and_hand_two_passes_left() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        let dealer = state.dealer;
        play_hand(&mut state);
        assert_eq!(state.phase, Phase::HandComplete);
        begin_next(&mut state);

        assert_eq!(state.phase, Phase::Passing);
        assert_eq!(state.hand_no, 2);
        assert_eq!(state.dealer, dealer.next(), "the deal rotates one seat");
        assert_eq!(passing::direction(2), Some(passing::PassDirection::Left));
        assert_eq!(state.current, Seat::ALL[0], "the lowest seat passes first");

        let given = pass_all(&mut state);
        for (giver, cards) in given.iter().enumerate() {
            let seat = Seat::ALL[giver];
            let receiver = passing::PassDirection::Left.target(seat);
            for card in cards {
                assert!(
                    state.hands[receiver as usize].contains(card),
                    "{}'s {card} went to the seat on its left",
                    seat
                );
                assert!(!state.hands[seat as usize].contains(card));
            }
        }
        assert_eq!(state.phase, Phase::Playing);
    }

    #[test]
    fn ac4_hand_four_has_no_pass_and_opens_in_play_with_two_of_clubs_on_lead() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        for _ in 0..3 {
            play_hand(&mut state);
            assert_eq!(
                state.phase,
                Phase::HandComplete,
                "three hands fit under 100"
            );
            begin_next(&mut state);
        }
        assert_eq!(state.hand_no, 4);
        assert_eq!(passing::direction(4), None, "hand 4 passes nothing (AC-3)");
        assert_eq!(state.phase, Phase::Playing);
        assert!(state.passes.iter().all(Option::is_none));
        let two_of_clubs = Card::new(Rank::Two, Suit::Clubs);
        assert!(state.hands[state.current as usize].contains(&two_of_clubs));
        assert_eq!(play::legal(&state, state.current), [two_of_clubs]);
    }

    #[test]
    fn ac3_the_view_carries_the_hands_pass_direction() {
        use crate::api::PassDirection as WirePassDirection;
        use crate::bidel::PassDirection;
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        for (hand_no, direction) in [
            (1, Some(PassDirection::Right)),
            (2, Some(PassDirection::Left)),
            (3, Some(PassDirection::Across)),
            (4, None),
            (5, Some(PassDirection::Right)),
        ] {
            state.hand_no = hand_no;
            assert_eq!(
                state.payload(Seat::South).pass_direction,
                direction,
                "hand {hand_no} carries Bidel's own direction (AC-3)"
            );
            assert_eq!(
                state.view(Seat::South).pass_direction,
                direction.map(WirePassDirection::from),
                "hand {hand_no} passes as the engine's cycle says (AC-3)"
            );
        }
    }

    #[test]
    fn the_view_carries_the_finished_hands_summary_and_the_four_scores() {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        assert_eq!(state.view(Seat::South).penalties, [0; 4], "0 at the deal");
        play_hand(&mut state);
        let view = state.view(Seat::South);
        assert_eq!(view.phase, Phase::HandComplete);
        assert_eq!(
            view.penalties,
            state.penalties.map(|cost| -(cost as i16)),
            "the view score is the negation of the seat's penalty cost"
        );
        assert!(
            view.penalties.iter().any(|score| *score < 0),
            "a hand takes its points away"
        );
        assert_eq!(view.last_hand, state.last_hand);
        assert_eq!(view.bidel_winner, None, "the match still runs");
        assert_eq!(view.winner, None, "the team field stays empty in Bidel");
    }
}
