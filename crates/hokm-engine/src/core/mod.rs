//! Trick-taking cells shared by every game: cards, seats/teams, the deck, follow-suit legality,
//! trick resolution and turn order.
//!
//! No game knowledge may appear here: the grep gate in `pnpm lint` fails if this tree names a
//! game, so a new game module can be added without editing this tree.

pub mod card;
pub mod deck;
pub mod seat;
pub mod trick;

pub use card::{Card, Rank, Suit};
pub use deck::{Deck, DECK_SIZE};
pub use seat::{Seat, Team, SEATS};
pub use trick::{is_legal, legal_cards, CompletedTrick, PlayedCard, Trick, TrickView};
