import type { Card } from './types'
import { RANKS, SUITS } from './types'

export { CardBack } from './CardBack'
export { CardButton } from './CardButton'
export { CardFace } from './CardFace'
export { CardFrame } from './CardFrame'
export { CourtArt } from './CourtArt'
export { SuitGlyph } from './SuitGlyph'
export { cardName } from './cardName'
export { sortHand } from './sortHand'
export { COURT_META } from './courtMeta'
export { PIP_LAYOUTS, PIP_SIZE } from './pipLayouts'
export { CARD_BACK, cardKey, RANKS, SUITS, type Card, type Rank, type Suit } from './types'

/** The whole deck in one stable order: every rank against every suit. */
export const cards = (): Card[] =>
  RANKS.flatMap((rank) => SUITS.map((suit) => ({ rank, suit } satisfies Card)))
