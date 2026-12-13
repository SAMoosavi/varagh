import { RANKS, SUITS, type Card, type Rank } from './types'

/** The fan reads strongest first: ace, then king down to two (not the deck's A,2,…,K order). */
const BY_RANK: readonly Rank[] = [RANKS[0], ...RANKS.slice(1).reverse()]

/**
 * A hand reads by suit, then by rank high to low (design brief, Table); the dealt order is not a
 * player's order. Display only: `legal` is still matched by card identity, never by position.
 */
export const sortHand = (cards: readonly Card[]): Card[] =>
  [...cards].sort(
    (a, b) =>
      SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || BY_RANK.indexOf(a.rank) - BY_RANK.indexOf(b.rank),
  )
