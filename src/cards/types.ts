// The presentation-side card vocabulary. Dependency-free on purpose: T10's wire types
// (`src/ipc/types.ts`) reference these names, and cards must not import the engine or the UI.
export const SUITS = ['hearts', 'diamonds', 'spades', 'clubs'] as const
export type Suit = (typeof SUITS)[number]

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const
export type Rank = (typeof RANKS)[number]

export interface Card {
  rank: Rank
  suit: Suit
}

/** Identity of the one shared back face in the gallery and, later, the deck widgets. */
export const CARD_BACK = 'back'
