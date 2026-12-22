//! Bidding arithmetic shared by the three levels (plan D8, AC-29/AC-30).
//!
//! A level owns two constants — the estimate at which it opens, and how many bid points it adds per
//! point above that — and these helpers do the rest. Nothing here invents a value: the engine's
//! legal list is the only source of a bid (AC-9), so an illegal bid is unrepresentable.

use crate::core::seat::Seat;
use crate::shelem::view::AuctionView;
use crate::shelem::AUCTION_MIN;

use super::strength::estimate;
use super::Observation;

/// The opening bid on the ladder, so a level's constants read against the values it bids.
pub(crate) const OPEN: u16 = AUCTION_MIN;
/// The contract this hand aims for, or `None` when it is not worth opening: a hand estimated at
/// `open` is worth the opening bid, and every point above it adds `slope` bid points.
pub(crate) fn aim(estimate: u16, open: u16, slope: u16) -> Option<u16> {
    (estimate >= open).then(|| OPEN.saturating_add((estimate - open).saturating_mul(slope)))
}

/// The highest legal bid at or below `target`, or `None` when the auction has already passed it.
/// `legal` arrives ascending from the engine, so this never re-derives the ladder.
pub(crate) fn cover(legal: &[u16], target: u16) -> Option<u16> {
    legal.iter().copied().rfind(|amount| *amount <= target)
}

/// The cheapest legal bid. Used when passing is not allowed (AC-12), so a forced opener always has
/// an answer even with a poor hand.
pub(crate) fn cheapest(legal: &[u16]) -> Option<u16> {
    legal.first().copied()
}

/// This seat's own estimate (AC-31: its hand is all it knows until the auction speaks).
pub(crate) fn own(obs: &Observation<'_>) -> u16 {
    estimate(obs.hand)
}

/// Whether this seat's side already holds the best bid, so a level need not compete with itself.
pub(crate) fn partner_leads(auction: &AuctionView, seat: Seat) -> bool {
    auction
        .high
        .is_some_and(|bid| bid.seat.team() == seat.team())
}
