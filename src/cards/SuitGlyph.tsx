import type { Suit } from './types'

// One path per suit on a 24x24 grid, straight/arc commands only, symmetric about x = 12
// (design brief, Card anatomy). The shape carries the suit, so grayscale keeps it legible (AC-49);
// the fill stays `currentColor` so the card's CSS sets --card-red / --card-ink in one place.
// Subpaths of spades/clubs are wound the same way, so the stem unions with the lobes under the
// default nonzero fill rule instead of punching a hole.
export const SUIT_PATHS: Record<Suit, string> = {
  // two circular lobes, point at the bottom, no stem
  hearts: 'M12 22.5 L22 8.5 A5 5 0 0 0 12 8.5 A5 5 0 0 0 2 8.5 Z',
  // rhombus: 10 wide at the waist, 22 tall, sharp corners
  diamonds: 'M12 1 L17 12 L12 23 L7 12 Z',
  // inverted heart on a 4-unit stem with a flared foot
  spades:
    'M12 1.5 L2 15.5 A5 5 0 0 0 12 15.5 A5 5 0 0 0 22 15.5 Z ' +
    'M10 12 V20 L8.5 23 H15.5 L14 20 V12 Z',
  // three equal lobes on a trefoil: centres 4.8 from the middle, radius 5.0, so the three circles
  // overlap the centroid (no pinhole) while their edges still cross at a visible cleft
  clubs:
    'M7 7.2 A5 5 0 1 0 17 7.2 A5 5 0 1 0 7 7.2 Z ' +
    'M2.84 14.4 A5 5 0 1 0 12.84 14.4 A5 5 0 1 0 2.84 14.4 Z ' +
    'M11.16 14.4 A5 5 0 1 0 21.16 14.4 A5 5 0 1 0 11.16 14.4 Z ' +
    'M10 12 V20 L8.5 23 H15.5 L14 20 V12 Z',
}

/**
 * Ink extents on the 24x24 grid. A pip is drawn in a 46-unit square, but its rectangle is this
 * ink: a diamond is 10 units wide where a heart is 20, which is what keeps the outer columns clear
 * of the index cartouches (src/test/cards.test.ts).
 */
export const SUIT_BOX: Record<Suit, { x1: number; y1: number; x2: number; y2: number }> = {
  hearts: { x1: 2, y1: 3.5, x2: 22, y2: 22.5 },
  diamonds: { x1: 7, y1: 1, x2: 17, y2: 23 },
  spades: { x1: 2, y1: 1.5, x2: 22, y2: 23 },
  clubs: { x1: 2.84, y1: 2.2, x2: 21.16, y2: 23 },
}

export interface SuitGlyphProps {
  suit: Suit
  /** Rendered box in user units; the 24x24 grid scales into it. */
  size?: number
  fill?: string
}

/** Decorative: the accessible name of a card comes from its button, never from the glyph. */
export function SuitGlyph({ suit, size = 24, fill = 'currentColor' }: SuitGlyphProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path d={SUIT_PATHS[suit]} fill={fill} />
    </svg>
  )
}
