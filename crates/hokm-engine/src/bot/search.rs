//! Hard: a one-hand lookahead over sampled deals (AC-27, plan D5's "search later").
//!
//! Plain card counting was measured at +0.9% over normal on 20 000 games — real, but far below the
//! 54% the contract asks for. What is left is not another heuristic but information: at a Hokm
//! table 39 of the 52 cards are unseen, and the choice that matters is which of them *could* beat
//! us. So each legal card is scored by playing the hand out on a handful of deals that are
//! consistent with everything public (hand sizes, out-of-suit discards), all four seats following
//! the counting policy, and counting the tricks our team takes.
//!
//! Determinism is not optional (AC-28): the samples come from the RNG derived from
//! `(seed, seq, seat)`, so polling `bot_turn` twice returns the same card. Nothing is retained
//! between decisions — the policy is still zero-sized and stateless.

use crate::api::BotObservation;
use crate::core::card::{Card, Suit};
use crate::core::deck::Deck;
use crate::core::seat::Seat;
use crate::core::trick::{legal_cards, Trick};
use crate::rng::Rng;

use super::hard::{voids, Voids};
use super::{
    bid::{aim, cheapest, cover, own, partner_leads},
    cheapness, lowest, strength, suit_lengths, BotPolicy, Counter,
};

/// Deals sampled per decision. Measured at 1000 deals x 2 sides against normal: 8 samples 0.534,
/// 16 samples 0.5655, 24 samples 0.5845. More than 24 buys little and costs the sim linearly.
const SAMPLES: usize = 24;

/// Swaps allowed when a sampled deal puts a card in a suit its seat has shown out of.
const REPAIRS: usize = 64;

pub struct Hard;

impl BotPolicy for Hard {
    fn call_trump(&self, obs: &BotObservation<'_>, _rng: &mut Rng) -> Suit {
        // The trump call is made on five cards, before any card is public: there is nothing to
        // sample. Length plus the high cards held is the best available signal.
        Counter.call_trump(obs)
    }

    fn choose(&self, obs: &BotObservation<'_>, legal: &[Card], rng: &mut Rng) -> Card {
        let Some(trump) = obs.trump else {
            return Counter.choose(obs, legal).unwrap_or(legal[0]);
        };
        if legal.len() < 2 {
            return legal[0];
        }

        let current = current_trick(obs);
        let unseen = unseen_cards(obs);
        let voids = voids(obs);
        let samples: Vec<[Vec<Card>; 4]> = (0..SAMPLES)
            .map(|_| sample(obs, &unseen, &voids, rng))
            .collect();

        let mut best = legal[0];
        let mut best_score = 0u32;
        for (index, card) in legal.iter().copied().enumerate() {
            let mut score = 0u32;
            for base in &samples {
                let mut dealt = base.clone();
                score += u32::from(rollout(&mut dealt, &current, obs.seat, card, trump));
            }
            if index == 0 || score > best_score {
                best_score = score;
                best = card;
            }
        }
        best
    }

    /// The level is the most selective bidder: it opens only on a hand clearly above a team's share
    /// (43), one bid point per estimate point, and supports a partner's contract only with a hand
    /// strong enough to stand behind it. Selectivity is accuracy — the estimate is the same one the
    /// other levels use, so what differs is the judgement around it.
    fn bid(
        &self,
        obs: &BotObservation<'_>,
        legal: &[u16],
        may_pass: bool,
        _rng: &mut Rng,
    ) -> Option<u16> {
        if !may_pass {
            return cheapest(legal);
        }
        let auction = obs.auction.as_ref()?;
        let estimate = own(obs);
        if partner_leads(auction, obs.seat) && estimate < 50 {
            return None;
        }
        aim(estimate, 46, 1).and_then(|goal| cover(legal, goal))
    }
}

/// The trick as it stands, rebuilt from the public view so the core resolves it (AC-16).
fn current_trick(obs: &BotObservation<'_>) -> Trick {
    let mut trick = Trick::new();
    if let Some(view) = &obs.trick {
        for (seat, card) in &view.plays {
            trick.play(*seat, *card);
        }
    }
    trick
}

/// Every card nobody has seen: the deck minus our hand minus everything played this hand.
fn unseen_cards(obs: &BotObservation<'_>) -> Vec<Card> {
    Deck::full()
        .into_cards()
        .into_iter()
        .filter(|card| !obs.hand.contains(card))
        .filter(|card| !obs.played.iter().any(|played| played.card == *card))
        .collect()
}

/// One deal consistent with the public state: the unseen cards handed to the other three seats in
/// their known sizes, with the seats that have shown out of a suit never given that suit.
fn sample(
    obs: &BotObservation<'_>,
    unseen: &[Card],
    voids: &Voids,
    rng: &mut Rng,
) -> [Vec<Card>; 4] {
    let mut pool = unseen.to_vec();
    for index in (1..pool.len()).rev() {
        let swap = rng.below(index as u64 + 1) as usize;
        pool.swap(index, swap);
    }

    let mut dealt: [Vec<Card>; 4] = [Vec::new(), Vec::new(), Vec::new(), Vec::new()];
    let mut taken = 0;
    for seat in Seat::ALL {
        if seat == obs.seat {
            continue;
        }
        let count = usize::from(obs.hand_counts[seat as usize]);
        let end = (taken + count).min(pool.len());
        dealt[seat as usize].extend_from_slice(&pool[taken..end]);
        taken = end;
    }
    dealt[obs.seat as usize] = obs.hand.to_vec();
    repair(&mut dealt, voids, obs.seat, rng);
    dealt
}

/// Swaps cards out of seats that cannot hold them (a seat void in a suit cannot have been dealt
/// one). Deals that violate nothing are returned untouched, which is the common case.
fn repair(dealt: &mut [Vec<Card>; 4], voids: &Voids, me: Seat, rng: &mut Rng) {
    for _ in 0..REPAIRS {
        let mut moved = false;
        'seat: for seat in Seat::ALL {
            if seat == me {
                continue;
            }
            for index in 0..dealt[seat as usize].len() {
                let card = dealt[seat as usize][index];
                if !voids[seat as usize][card.suit as usize] {
                    continue;
                }
                for _ in 0..4 {
                    let donor = Seat::ALL[rng.below(4) as usize];
                    if donor == me || donor == seat || dealt[donor as usize].is_empty() {
                        continue;
                    }
                    let pick = rng.below(dealt[donor as usize].len() as u64) as usize;
                    let other = dealt[donor as usize][pick];
                    if voids[donor as usize][card.suit as usize]
                        || voids[seat as usize][other.suit as usize]
                    {
                        continue;
                    }
                    dealt[donor as usize][pick] = card;
                    dealt[seat as usize][index] = other;
                    moved = true;
                    break 'seat;
                }
            }
        }
        if !moved {
            return;
        }
    }
}

/// Plays the hand out from our card and returns the tricks our team takes from here on.
///
/// The sampled deal is mutated and then restored card by card, so one sample serves every
/// candidate card without being deep-cloned twelve times.
fn rollout(dealt: &mut [Vec<Card>; 4], trick: &Trick, seat: Seat, card: Card, trump: Suit) -> u8 {
    let mut undo = Vec::with_capacity(20);
    let won = play_out(dealt, trick, seat, card, trump, &mut undo);
    for (seat, card) in undo.into_iter().rev() {
        dealt[seat as usize].push(card);
    }
    won
}

fn play_out(
    dealt: &mut [Vec<Card>; 4],
    trick: &Trick,
    seat: Seat,
    card: Card,
    trump: Suit,
    undo: &mut Vec<(Seat, Card)>,
) -> u8 {
    let team = seat.team();
    let mut trick = trick.clone();
    take(dealt, seat, card, undo);
    if !trick.play(seat, card) {
        return 0;
    }

    let mut won = 0u8;
    let mut next = seat.next();
    loop {
        while trick.plays().len() < 4 {
            let hand = &dealt[next as usize];
            let legal = legal_cards(hand, trick.led_suit());
            let Some(choice) = play_choice(hand, &trick, &legal, trump, next) else {
                return won;
            };
            take(dealt, next, choice, undo);
            if !trick.play(next, choice) {
                return won;
            }
            if trick.plays().len() < 4 {
                next = next.next();
            }
        }

        let Some(winner) = trick.winner(Some(trump)) else {
            return won;
        };
        if winner.team() == team {
            won = won.saturating_add(1);
        }
        if dealt.iter().all(Vec::is_empty) {
            return won;
        }
        next = winner;
        trick = Trick::new();
    }
}

/// Removes `card` from `seat`'s hand, recording it so `rollout` can put it back.
fn take(dealt: &mut [Vec<Card>; 4], seat: Seat, card: Card, undo: &mut Vec<(Seat, Card)>) {
    if let Some(index) = dealt[seat as usize].iter().position(|held| *held == card) {
        dealt[seat as usize].remove(index);
        undo.push((seat, card));
    }
}

/// The rollout's play: the counting policy's shape, on plain dealt (no observation to build).
fn play_choice(
    hand: &[Card],
    trick: &Trick,
    legal: &[Card],
    trump: Suit,
    seat: Seat,
) -> Option<Card> {
    if legal.is_empty() {
        return None;
    }
    if trick.plays().is_empty() {
        let lengths = suit_lengths(hand);
        return legal
            .iter()
            .copied()
            .filter(|card| card.suit != trump)
            .min_by_key(|card| (lengths[card.suit as usize], u8::MAX - strength(*card)))
            .or_else(|| legal.iter().copied().max_by_key(|card| strength(*card)));
    }
    if trick
        .winner(Some(trump))
        .is_some_and(|winner| winner.team() == seat.team())
    {
        return lowest(legal, Some(trump));
    }
    legal
        .iter()
        .copied()
        .filter(|card| takes(trick, seat, *card, trump))
        .min_by_key(|card| cheapness(*card, Some(trump)))
        .or_else(|| lowest(legal, Some(trump)))
}

fn takes(trick: &Trick, seat: Seat, card: Card, trump: Suit) -> bool {
    let mut probe = trick.clone();
    probe.play(seat, card);
    probe.winner(Some(trump)) == Some(seat)
}
