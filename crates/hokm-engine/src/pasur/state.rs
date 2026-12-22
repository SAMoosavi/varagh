//! Pasur state machine: a deal is six waves of four cards, a match is deals to 62.
//!
//! Every check runs before any mutation, so a refused action leaves the state untouched (plan D2);
//! `seq` advances only on success.

use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::api::{BotTurn, Difficulty, EngineError};
use crate::core::card::Card;
use crate::core::seat::Seat;
use crate::games::AnyAction;
use crate::pasur::deal::{self, Deal};
use crate::pasur::rules::{self, Clear, LegalMove};
use crate::pasur::scoring;
use crate::pasur::view::{DealSummary, LastAction};
use crate::pasur::{LOCAL, MATCH_TARGET, SEATS};
use crate::rng::Rng;

/// Pasur's phases (plan D1): play a deal, see its result, or finish the match.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Playing,
    DealComplete,
    MatchComplete,
}

/// One Pasur move: play a card (with the table subset it captures, if any), or start the next
/// deal from a deal end. The acting seat is derived from state.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    PlayCard { card: Card, take: Vec<Card> },
    BeginNextDeal,
}

/// One Pasur match: the live deal plus its protocol counter and match totals.
#[derive(Debug)]
pub struct GameState {
    pub(super) seed: u64,
    pub(super) difficulty: Difficulty,
    pub(super) target: u16,
    pub(super) seq: u32,
    pub(super) phase: Phase,
    pub(super) hand_no: u16,
    /// The seat that starts the current deal: alternates every deal (spec decision 7).
    pub(super) first: u8,
    /// The seat to play next while `Playing`.
    pub(super) current: u8,
    pub(super) deck: Vec<Card>,
    pub(super) table: Vec<Card>,
    pub(super) hands: [Vec<Card>; SEATS],
    pub(super) caps: [Vec<Card>; SEATS],
    pub(super) surs: [u8; SEATS],
    /// Last seat that took cards from the table; sweeps at deal end go to it.
    pub(super) last_cap: Option<u8>,
    pub(super) scores: [u16; SEATS],
    pub(super) last_deal: Option<DealSummary>,
    pub(super) last_action: Option<LastAction>,
    pub(super) winner: Option<u8>,
}

impl GameState {
    /// Starts a match: the local human starts deal 1 (spec decision 7), then first alternates.
    pub fn new_match(seed: Option<u64>, difficulty: Difficulty) -> Self {
        Self::with_target(seed, difficulty, MATCH_TARGET)
    }

    /// The same match at a different target, so tests can reach the match end without 62 points.
    pub fn with_target(seed: Option<u64>, difficulty: Difficulty, target: u16) -> Self {
        let seed = seed.unwrap_or_else(seed_from_clock);
        let mut state = Self {
            seed,
            difficulty,
            target,
            seq: 0,
            phase: Phase::Playing,
            hand_no: 1,
            first: LOCAL,
            current: LOCAL,
            deck: Vec::new(),
            table: Vec::new(),
            hands: std::array::from_fn(|_| Vec::new()),
            caps: std::array::from_fn(|_| Vec::new()),
            surs: [0; SEATS],
            last_cap: None,
            scores: [0; SEATS],
            last_deal: None,
            last_action: None,
            winner: None,
        };
        state.start_deal();
        state
    }

    /// The match seed: bot decisions derive their stream from it, so a match replays exactly.
    pub fn seed(&self) -> u64 {
        self.seed
    }

    /// The protocol counter: the envelope's `seq`.
    pub fn seq(&self) -> u32 {
        self.seq
    }

    pub fn difficulty(&self) -> Difficulty {
        self.difficulty
    }

    /// Applies one action. Every check runs before any mutation, so `Err` leaves the state alone.
    pub fn act(&mut self, seq: u32, action: Action) -> Result<(), EngineError> {
        if seq != self.seq {
            return Err(EngineError::StaleSeq);
        }
        match action {
            Action::PlayCard { card, take } => self.play_card(card, &take)?,
            Action::BeginNextDeal => self.begin_next_deal()?,
        }
        self.seq = self.seq.wrapping_add(1);
        Ok(())
    }

    fn start_deal(&mut self) {
        let Deal { deck, table, hands } = deal::new_deal(self.seed, self.hand_no, self.first);
        self.deck = deck;
        self.table = table;
        self.hands = hands;
        self.caps = std::array::from_fn(|_| Vec::new());
        self.surs = [0; SEATS];
        self.last_cap = None;
        self.last_action = None;
        self.current = self.first;
        self.winner = None;
        self.phase = Phase::Playing;
    }

    /// Plays one card from `current`'s hand, optionally naming the table subset it captures.
    ///
    /// The acting seat is derived from state. A card with captures must take one; one option is
    /// auto-picked from an empty `take`, several need a matching request, and a card with no
    /// capture must ask for none.
    fn play_card(&mut self, card: Card, requested_take: &[Card]) -> Result<(), EngineError> {
        if self.phase != Phase::Playing {
            return Err(EngineError::WrongPhase);
        }
        let seat = self.current;
        let seat_index = usize::from(seat) % SEATS;
        let hand_index = self.hands[seat_index]
            .iter()
            .position(|held| *held == card)
            .ok_or(EngineError::IllegalCard)?;
        let actual_take =
            rules::resolve(&self.table, card, requested_take).ok_or(EngineError::IllegalCard)?;

        self.hands[seat_index].remove(hand_index);
        let mut sur = false;
        let mut no_sur = None;
        if actual_take.is_empty() {
            self.table.push(card);
        } else {
            self.table.retain(|held| !actual_take.contains(held));
            self.caps[seat_index].push(card);
            self.caps[seat_index].extend(actual_take.iter().copied());
            self.last_cap = Some(seat);
            if self.table.is_empty() {
                match rules::clear(card, !self.deck.is_empty()) {
                    Clear::Sur => {
                        self.surs[seat_index] = self.surs[seat_index].saturating_add(1);
                        sur = true;
                    }
                    Clear::NoSur(reason) => no_sur = Some(reason),
                }
            }
        }

        self.current = 1 - seat;
        let mut sweep = Vec::new();
        let mut sweeper = None;
        let mut dealt = false;
        if self.hands.iter().all(Vec::is_empty) {
            if !self.deck.is_empty() {
                self.current = self.first;
                deal::deal4(&mut self.deck, &mut self.hands, self.first);
                dealt = true;
            } else {
                if !self.table.is_empty() {
                    if let Some(capturer) = self.last_cap {
                        sweep = self.table.clone();
                        self.caps[usize::from(capturer) % SEATS].extend(sweep.iter().copied());
                        self.table.clear();
                        sweeper = Some(capturer);
                    }
                }
                self.finish_deal();
            }
        }
        self.last_action = Some(LastAction {
            seat,
            card,
            take: actual_take,
            sur,
            no_sur,
            sweep,
            sweeper,
            dealt,
        });
        Ok(())
    }

    /// Scores the deal into the match totals and decides whether another deal is needed.
    fn finish_deal(&mut self) {
        let deal_scores = scoring::score(&self.caps, self.surs);
        for (total, gained) in self.scores.iter_mut().zip(deal_scores.iter()) {
            *total = total.saturating_add(gained.total);
        }
        self.winner = scoring::match_winner(self.scores, self.target);
        self.phase = if self.winner.is_some() {
            Phase::MatchComplete
        } else {
            Phase::DealComplete
        };
        self.last_deal = Some(DealSummary {
            hand_no: self.hand_no,
            scores: deal_scores,
            totals: self.scores,
            next_first: 1 - self.first,
        });
    }

    fn begin_next_deal(&mut self) -> Result<(), EngineError> {
        if self.phase != Phase::DealComplete {
            return Err(EngineError::WrongPhase);
        }
        self.hand_no = self.hand_no.saturating_add(1);
        self.first = 1 - self.first;
        self.start_deal();
        Ok(())
    }

    /// The legal moves for the seat on turn, or empty when it is not that seat's turn.
    pub fn legal_moves(&self, seat: u8) -> Vec<LegalMove> {
        if self.phase == Phase::Playing && self.current == seat {
            rules::moves(&self.table, &self.hands[usize::from(seat) % SEATS])
        } else {
            Vec::new()
        }
    }

    /// Everything a Pasur policy may see: its own hand and the public table, captured cards,
    /// deck size and opponent hand count. The opponent's hand has no field here.
    pub fn observe(&self, seat: u8) -> crate::pasur::bot::Observation<'_> {
        let seat_index = usize::from(seat) % SEATS;
        crate::pasur::bot::Observation {
            hand: &self.hands[seat_index],
            table: &self.table,
            caps: &self.caps,
            deck_len: self.deck.len(),
            opponent_hand_len: self.hands[1 - seat_index].len() as u8,
        }
    }

    /// One Pasur decision for the seat on turn through the level's policy (plan D6, AC-15).
    pub fn bot_turn(&self, level: Difficulty) -> Option<BotTurn> {
        if self.phase != Phase::Playing {
            return None;
        }
        let seat = self.current;
        let observation = self.observe(seat);
        let legal = self.legal_moves(seat);
        let policy = crate::pasur::bot::for_level(level);
        let mut rng = Rng::derive(self.seed, self.seq, trick_seat(seat));
        let choice = policy.play(&observation, &legal, &mut rng);
        Some(BotTurn {
            action: AnyAction::Pasur(Action::PlayCard {
                card: choice.card,
                take: choice.take,
            }),
            think_ms: crate::bot::think_ms(self.seed, self.seq, trick_seat(seat)),
            level,
        })
    }
}

/// Pasur's 0/1 seats map to the crate RNG's lanes without leaking the four-seat ring into a view.
fn trick_seat(seat: u8) -> Seat {
    if seat == 0 {
        Seat::South
    } else {
        Seat::North
    }
}

/// Seed when the client passes `None` (plan D4): the clock decides the deal for this match.
fn seed_from_clock() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_nanos() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::card::{Rank, Suit};
    use crate::core::seat::Seat;
    use crate::pasur::view::View;
    use crate::pasur::NoSur;

    fn card(rank: Rank, suit: Suit) -> Card {
        Card::new(rank, suit)
    }

    /// A state with an empty deck and a chosen table/hand, ready for one deciding play.
    fn staged(table: Vec<Card>, hand0: Vec<Card>, hand1: Vec<Card>, deck: Vec<Card>) -> GameState {
        let mut state = GameState::new_match(Some(7), Difficulty::Normal);
        state.phase = Phase::Playing;
        state.hand_no = 1;
        state.first = 0;
        state.current = 0;
        state.table = table;
        state.hands = [hand0, hand1];
        state.deck = deck;
        state.caps = [Vec::new(), Vec::new()];
        state.surs = [0, 0];
        state.last_cap = None;
        state.last_action = None;
        state.scores = [0, 0];
        state.last_deal = None;
        state.winner = None;
        state
    }

    #[test]
    fn new_match_puts_the_local_human_on_turn_with_four_cards_and_four_on_the_table() {
        let state = GameState::new_match(Some(42), Difficulty::Normal);
        let view = state.view(LOCAL);
        assert_eq!(view.phase, Phase::Playing);
        assert_eq!(view.target, 62);
        assert_eq!(view.hand_no, 1);
        assert_eq!(view.current, LOCAL);
        assert_eq!(view.your_hand.len(), 4);
        assert_eq!(view.table.len(), 4);
        assert!(view.table.iter().all(|card| !rules::is_jack(*card)));
        assert_eq!(view.hand_counts, [4, 4]);
        assert_eq!(view.deck_count, 40);
        assert_eq!(view.scores, [0, 0]);
        assert_eq!(view.surs, [0, 0]);
        assert_eq!(state.turn(), crate::api::Turn::Human);
        assert!(view.legal.iter().all(|m| view.your_hand.contains(&m.card)));
    }

    #[test]
    fn view_never_carries_the_opponents_hand() {
        let state = GameState::new_match(Some(7), Difficulty::Normal);
        let north_card = state.hands[1][0];
        let south_view = state.view(0);
        assert!(
            !south_view.your_hand.contains(&north_card),
            "the south view holds only south's four cards"
        );
        let json = serde_json::to_string(&south_view).expect("serialises");
        assert!(!json.contains("\"opponent"));
        let view = state.view(0);
        assert_eq!(view.hand_counts[1], 4, "the count is public");
    }

    #[test]
    fn a_numeric_card_must_take_and_multi_subset_needs_a_choice() {
        let table = vec![
            card(Rank::Five, Suit::Clubs),
            card(Rank::Three, Suit::Diamonds),
            card(Rank::Two, Suit::Hearts),
            card(Rank::Nine, Suit::Spades),
        ];
        let six = card(Rank::Six, Suit::Clubs);
        let mut state = staged(
            table.clone(),
            vec![six],
            vec![card(Rank::King, Suit::Spades)],
            vec![],
        );
        assert_eq!(
            state.act(
                state.seq,
                Action::PlayCard {
                    card: six,
                    take: vec![]
                }
            ),
            Err(EngineError::IllegalCard),
            "two takes exist, so an empty take cannot pick one"
        );
        let before = state.view(0);
        assert_eq!(
            state.act(
                state.seq,
                Action::PlayCard {
                    card: six,
                    take: vec![card(Rank::Nine, Suit::Spades)]
                }
            ),
            Err(EngineError::IllegalCard),
            "9 does not sum to 11 with 6"
        );
        assert_eq!(state.view(0), before, "refusals leave the state untouched");
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: six,
                    take: vec![
                        card(Rank::Three, Suit::Diamonds),
                        card(Rank::Two, Suit::Hearts),
                    ],
                },
            )
            .expect("3 + 2 takes the six");
        assert_eq!(
            state.caps[0],
            vec![
                six,
                card(Rank::Two, Suit::Hearts),
                card(Rank::Three, Suit::Diamonds)
            ]
        );
        assert_eq!(
            state.table,
            vec![
                card(Rank::Five, Suit::Clubs),
                card(Rank::Nine, Suit::Spades)
            ]
        );
        assert_eq!(
            state.last_action.as_ref().map(|a| a.take.clone()),
            Some(vec![
                card(Rank::Two, Suit::Hearts),
                card(Rank::Three, Suit::Diamonds),
            ])
        );
    }

    #[test]
    fn a_single_take_is_auto_picked_and_a_non_taking_card_must_not_name_one() {
        let six = card(Rank::Six, Suit::Clubs);
        let five = card(Rank::Five, Suit::Clubs);
        let mut state = staged(
            vec![five],
            vec![six],
            vec![card(Rank::Two, Suit::Clubs)],
            vec![],
        );
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: six,
                    take: vec![],
                },
            )
            .expect("the single take is automatic");
        assert_eq!(state.caps[0], vec![six, five]);
        assert_eq!(
            state.last_action.as_ref().and_then(|action| action.sweeper),
            None,
            "a mid-deal take sweeps nothing"
        );

        let seven = card(Rank::Seven, Suit::Clubs);
        let table_two = card(Rank::Two, Suit::Clubs);
        let mut state = staged(
            vec![table_two],
            vec![seven],
            vec![card(Rank::Three, Suit::Clubs)],
            vec![],
        );
        assert_eq!(
            state.act(
                state.seq,
                Action::PlayCard {
                    card: seven,
                    take: vec![table_two],
                }
            ),
            Err(EngineError::IllegalCard)
        );
        // 7 needs 4; 2 is not 4, so it places on the table.
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: seven,
                    take: vec![],
                },
            )
            .expect("placing is legal when no take exists");
        assert_eq!(state.table, vec![table_two, seven]);
    }

    #[test]
    fn jack_queen_and_king_obey_their_own_take_rules() {
        let q = card(Rank::Queen, Suit::Clubs);
        let k = card(Rank::King, Suit::Hearts);
        let five = card(Rank::Five, Suit::Diamonds);
        let jack = card(Rank::Jack, Suit::Spades);

        // A jack takes every non-Q/K table card.
        let hjack = card(Rank::Jack, Suit::Hearts);
        let mut state = staged(
            vec![q, five, k, jack],
            vec![hjack],
            vec![card(Rank::Two, Suit::Clubs)],
            vec![],
        );
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: hjack,
                    take: vec![five, jack],
                },
            )
            .expect("the jack takes non-Q/K cards");
        assert_eq!(state.table, vec![q, k]);
        assert_eq!(state.caps[0], vec![hjack, five, jack]);

        // A jack with only Q/K cannot take and stays on the table.
        let mut state = staged(
            vec![q, k],
            vec![hjack],
            vec![card(Rank::Two, Suit::Clubs)],
            vec![],
        );
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: hjack,
                    take: vec![],
                },
            )
            .expect("a jack with only Q/K places");
        assert_eq!(state.table, vec![q, k, hjack]);

        // A queen takes one matching queen; a king takes one matching king.
        let q2 = card(Rank::Queen, Suit::Hearts);
        let mut state = staged(
            vec![q, k, q2],
            vec![card(Rank::Queen, Suit::Spades)],
            vec![card(Rank::Two, Suit::Clubs)],
            vec![],
        );
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: card(Rank::Queen, Suit::Spades),
                    take: vec![q2],
                },
            )
            .expect("the queen takes one queen");
        assert_eq!(state.table, vec![q, k]);
        let mut state = staged(
            vec![q, k],
            vec![card(Rank::King, Suit::Spades)],
            vec![card(Rank::Two, Suit::Clubs)],
            vec![],
        );
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: card(Rank::King, Suit::Spades),
                    take: vec![k],
                },
            )
            .expect("the king takes the king");
        assert_eq!(state.table, vec![q]);
    }

    #[test]
    fn sur_scores_on_a_non_jack_clear_while_the_deck_holds_cards_but_not_on_the_last_wave() {
        let ace = card(Rank::Ace, Suit::Hearts);
        let ten = card(Rank::Ten, Suit::Clubs);
        // Deck non-empty: a numeric clear is a sur.
        let mut state = staged(
            vec![ace],
            vec![ten],
            vec![card(Rank::Two, Suit::Clubs)],
            vec![card(Rank::Three, Suit::Clubs)],
        );
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: ten,
                    take: vec![ace],
                },
            )
            .expect("10 takes ace for 11");
        assert_eq!(state.surs, [1, 0]);
        let action = state.last_action.clone().expect("last action");
        assert!(action.sur);
        assert_eq!(action.no_sur, None);

        // Deck empty (last wave): the same clear is not a sur, it is `last`.
        let mut state = staged(
            vec![ace],
            vec![ten],
            vec![card(Rank::Two, Suit::Clubs)],
            vec![],
        );
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: ten,
                    take: vec![ace],
                },
            )
            .expect("the last wave still captures");
        assert_eq!(state.surs, [0, 0]);
        let action = state.last_action.clone().expect("last action");
        assert!(!action.sur);
        assert_eq!(action.no_sur, Some(NoSur::Last));

        // A jack clear is never a sur, even with cards left in the deck; it is `jack`.
        let jack = card(Rank::Jack, Suit::Hearts);
        let mut state = staged(
            vec![card(Rank::Five, Suit::Clubs)],
            vec![jack],
            vec![card(Rank::Two, Suit::Clubs)],
            vec![card(Rank::Three, Suit::Clubs)],
        );
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: jack,
                    take: vec![card(Rank::Five, Suit::Clubs)],
                },
            )
            .expect("jack takes the five");
        assert_eq!(state.surs, [0, 0]);
        let action = state.last_action.clone().expect("last action");
        assert!(!action.sur);
        assert_eq!(action.no_sur, Some(NoSur::Jack));
    }

    #[test]
    fn end_of_deal_sweeps_the_remainder_to_the_last_capturer_without_a_sur() {
        // South captured earlier (last_cap), then South plays a non-taking last card that leaves
        // cards on the table and empties both hands with an empty deck.
        let last_six = card(Rank::Six, Suit::Clubs);
        let table_two = card(Rank::Two, Suit::Clubs);
        let table_eight = card(Rank::Eight, Suit::Diamonds);
        let mut state = staged(vec![table_two, table_eight], vec![last_six], vec![], vec![]);
        state.last_cap = Some(0);
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: last_six,
                    take: vec![],
                },
            )
            .expect("last card places");
        let action = state.last_action.clone().expect("last action");
        assert_eq!(
            action.sweep,
            vec![table_two, table_eight, last_six],
            "the remainder goes to the last capturer"
        );
        assert_eq!(action.sweeper, Some(0), "the receiver is on the wire");
        assert!(!action.sur);
        assert_eq!(state.surs, [0, 0], "a sweep is never a sur");
        assert!(state.table.is_empty());
        assert_eq!(
            state.caps[0],
            vec![table_two, table_eight, last_six],
            "the swept cards are in the capturer's pile"
        );
        assert_eq!(state.phase, Phase::DealComplete);
    }

    #[test]
    fn sweep_names_the_actor_or_the_opponent_whichever_last_captured() {
        let last_six = card(Rank::Six, Suit::Clubs);
        let table_two = card(Rank::Two, Suit::Clubs);
        let table_eight = card(Rank::Eight, Suit::Diamonds);

        // The actor (seat 0) plays the final card and also holds last_cap: [10, 20] -> [13, 20].
        let mut state = staged(vec![table_two, table_eight], vec![last_six], vec![], vec![]);
        state.caps = [
            vec![card(Rank::Four, Suit::Hearts); 10],
            vec![card(Rank::Five, Suit::Spades); 20],
        ];
        state.last_cap = Some(0);
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: last_six,
                    take: vec![],
                },
            )
            .expect("last card places");
        let action = state.last_action.clone().expect("last action");
        assert_eq!(action.sweeper, Some(0), "the actor received the sweep");
        assert_eq!(action.sweep.len(), 3);
        assert_eq!(
            (state.caps[0].len(), state.caps[1].len()),
            (13, 20),
            "the sweep goes to the actor's pile"
        );

        // Seat 0 plays the final card, but seat 1 was the last capturer: [10, 20] -> [10, 23].
        let mut state = staged(vec![table_two, table_eight], vec![last_six], vec![], vec![]);
        state.caps = [
            vec![card(Rank::Four, Suit::Hearts); 10],
            vec![card(Rank::Five, Suit::Spades); 20],
        ];
        state.last_cap = Some(1);
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: last_six,
                    take: vec![],
                },
            )
            .expect("last card places");
        let action = state.last_action.clone().expect("last action");
        assert_eq!(
            action.sweeper,
            Some(1),
            "the sweep goes to the last capturer"
        );
        assert_eq!(action.sweep.len(), 3);
        assert_eq!(
            (state.caps[0].len(), state.caps[1].len()),
            (10, 23),
            "the sweep goes to the opponent's pile"
        );
    }

    #[test]
    fn an_empty_table_has_no_sweep_and_no_sweeper() {
        let ace = card(Rank::Ace, Suit::Hearts);
        let ten = card(Rank::Ten, Suit::Clubs);
        let mut state = staged(vec![ace], vec![ten], vec![], vec![]);
        state.last_cap = Some(1);
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: ten,
                    take: vec![ace],
                },
            )
            .expect("last card clears the table");
        let action = state.last_action.clone().expect("last action");
        assert!(action.sweep.is_empty());
        assert_eq!(
            action.sweeper, None,
            "nothing was swept, so nobody is named"
        );
        assert_eq!(action.no_sur, Some(NoSur::Last));
        assert_eq!(state.phase, Phase::DealComplete);
    }

    #[test]
    fn deal_scores_accumulate_and_first_alternates_each_deal() {
        let mut state = staged(vec![], vec![], vec![], vec![]);
        // Give South a full clubs majority and the two special cards via caps directly.
        state.caps = [
            vec![
                card(Rank::Two, Suit::Clubs),
                card(Rank::Ten, Suit::Diamonds),
                card(Rank::Three, Suit::Clubs),
                card(Rank::Four, Suit::Clubs),
                card(Rank::Five, Suit::Clubs),
                card(Rank::Six, Suit::Clubs),
                card(Rank::Seven, Suit::Clubs),
                card(Rank::Eight, Suit::Clubs),
            ],
            vec![card(Rank::Ace, Suit::Spades)],
        ];
        state.surs = [1, 0];
        state.last_cap = Some(0);
        let last = card(Rank::Eight, Suit::Hearts);
        state.hands = [vec![last], vec![]];
        state.table = vec![];
        state.deck = vec![];
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: last,
                    take: vec![],
                },
            )
            .expect("last card ends deal");
        let view = state.view(0);
        assert_eq!(view.phase, Phase::DealComplete);
        assert_eq!(view.scores, [7 + 2 + 3 + 5, 1]);
        let summary = view.last_deal.expect("deal summary");
        assert_eq!(summary.hand_no, 1);
        assert_eq!(summary.next_first, 1);
        assert_eq!(summary.scores[0].clubs, 7);
        assert_eq!(summary.scores[0].club_points, 7);
        assert_eq!(summary.scores[0].two_club_points, 2);
        assert_eq!(summary.scores[0].ten_diamond_points, 3);
        assert_eq!(summary.scores[0].sur_points, 5);
        assert_eq!(summary.totals, [17, 1]);
        assert_eq!(state.turn(), crate::api::Turn::Idle);

        let next = Action::BeginNextDeal;
        state
            .act(state.seq, next.clone())
            .expect("next deal starts");
        let view = state.view(0);
        assert_eq!(view.phase, Phase::Playing);
        assert_eq!(view.hand_no, 2);
        assert_eq!(view.current, 1, "first alternates to the other seat");
        assert_eq!(view.scores, [17, 1], "totals carry over");
        assert_eq!(view.surs, [0, 0]);
        assert_eq!(view.deck_count, 40);
        assert_eq!(state.first, 1);
        assert_eq!(
            state.act(state.seq, Action::BeginNextDeal),
            Err(EngineError::WrongPhase),
            "another deal cannot start mid-play"
        );
    }

    #[test]
    fn first_to_62_ends_the_match_and_higher_total_wins() {
        // Seat 0 crosses 62 but seat 1 has a higher total: seat 1 wins.
        let mut state = GameState::with_target(Some(7), Difficulty::Normal, 62);
        state.phase = Phase::Playing;
        state.scores = [60, 61];
        state.caps = [
            vec![card(Rank::Ace, Suit::Hearts)],
            vec![card(Rank::Ace, Suit::Spades), card(Rank::Ace, Suit::Clubs)],
        ];
        state.surs = [0, 0];
        state.last_cap = Some(0);
        state.table = vec![];
        state.deck = vec![];
        state.hands = [vec![card(Rank::Two, Suit::Diamonds)], vec![]];
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: card(Rank::Two, Suit::Diamonds),
                    take: vec![],
                },
            )
            .expect("last card");
        assert_eq!(state.scores, [61, 63]);
        assert_eq!(state.view(0).phase, Phase::MatchComplete);
        assert_eq!(state.view(0).winner, Some(1));
        assert_eq!(state.turn(), crate::api::Turn::Idle);
        assert_eq!(
            state.act(state.seq, Action::BeginNextDeal),
            Err(EngineError::WrongPhase)
        );
    }

    #[test]
    fn level_totals_at_or_above_62_play_another_deal() {
        let mut state = GameState::with_target(Some(7), Difficulty::Normal, 62);
        state.phase = Phase::Playing;
        // Deal totals [7, 1] take 55..61 to 62 each.
        state.caps = [
            vec![
                card(Rank::Three, Suit::Clubs),
                card(Rank::Four, Suit::Clubs),
                card(Rank::Five, Suit::Clubs),
                card(Rank::Six, Suit::Clubs),
                card(Rank::Seven, Suit::Clubs),
                card(Rank::Eight, Suit::Clubs),
                card(Rank::Nine, Suit::Clubs),
            ],
            vec![card(Rank::Ace, Suit::Spades)],
        ];
        state.scores = [55, 61];
        state.last_cap = Some(0);
        state.table = vec![];
        state.deck = vec![];
        state.hands = [vec![card(Rank::Two, Suit::Diamonds)], vec![]];
        state
            .act(
                state.seq,
                Action::PlayCard {
                    card: card(Rank::Two, Suit::Diamonds),
                    take: vec![],
                },
            )
            .expect("last card");
        assert_eq!(state.scores, [62, 62], "totals level at 62");
        assert_eq!(state.view(0).phase, Phase::DealComplete);
        assert_eq!(state.view(0).winner, None);
        assert_eq!(state.turn(), crate::api::Turn::Idle);
        state
            .act(state.seq, Action::BeginNextDeal)
            .expect("a level match plays another deal");
        assert_eq!(state.hand_no, 2);
        assert_eq!(state.view(0).scores, [62, 62]);
    }

    #[test]
    fn a_wrong_turn_seat_has_no_legal_moves_and_bot_answers_for_every_seat() {
        let state = GameState::new_match(Some(7), Difficulty::Normal);
        assert!(!state.legal_moves(0).is_empty());
        assert!(state.legal_moves(1).is_empty());
        let bot = state
            .bot_turn(Difficulty::Hard)
            .expect("current seat has a move");
        assert!(
            matches!(bot.action, AnyAction::Pasur(Action::PlayCard { .. })),
            "{:?}",
            bot.action
        );
    }

    #[test]
    fn view_legal_lists_every_take_subset_for_the_seat_on_turn() {
        let six = card(Rank::Six, Suit::Clubs);
        let state = staged(
            vec![
                card(Rank::Five, Suit::Clubs),
                card(Rank::Three, Suit::Diamonds),
                card(Rank::Two, Suit::Hearts),
            ],
            vec![six],
            vec![card(Rank::Nine, Suit::Spades)],
            vec![],
        );
        let view: View = state.view(0);
        assert_eq!(
            view.legal.len(),
            2,
            "both subsets for the six are legal moves"
        );
        assert_eq!(view.legal[0].card, six);
        assert_eq!(view.legal[1].card, six);
        assert_ne!(view.legal[0].take, view.legal[1].take);
        assert!(
            state.view(1).legal.is_empty(),
            "the idle seat gets no moves"
        );
    }

    #[test]
    fn invalid_card_or_take_is_refused_without_mutation() {
        let five = card(Rank::Five, Suit::Clubs);
        let mut state = staged(
            vec![five],
            vec![card(Rank::Six, Suit::Clubs)],
            vec![],
            vec![],
        );
        let before = state.view(0);
        assert_eq!(
            state.act(
                state.seq,
                Action::PlayCard {
                    card: card(Rank::Seven, Suit::Clubs),
                    take: vec![],
                }
            ),
            Err(EngineError::IllegalCard),
            "the card is not in hand"
        );
        assert_eq!(state.view(0), before);
        assert_eq!(
            state.act(
                state.seq.wrapping_add(1),
                Action::PlayCard {
                    card: card(Rank::Six, Suit::Clubs),
                    take: vec![five],
                }
            ),
            Err(EngineError::StaleSeq)
        );
        assert_eq!(state.view(0), before);
    }

    #[test]
    fn bot_turn_is_a_pure_function_of_seed_seq_and_seat() {
        let mut state = GameState::new_match(Some(42), Difficulty::Normal);
        for _ in 0..6 {
            let first = state.bot_turn(Difficulty::Normal).expect("a move");
            let again = state.bot_turn(Difficulty::Normal).expect("same move");
            assert_eq!(first.action, again.action);
            assert_eq!(first.think_ms, again.think_ms);
            let seat = state.current;
            assert_eq!(
                trick_seat(seat),
                if seat == 0 { Seat::South } else { Seat::North }
            );
            let AnyAction::Pasur(action) = first.action else {
                panic!("pasur bot returns pasur action");
            };
            state.act(state.seq, action).expect("bot move is legal");
        }
    }
}
