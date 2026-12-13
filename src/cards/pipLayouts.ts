import type { Rank } from './types'

export interface Pip {
  x: number
  y: number
}

export type PipRank = Exclude<Rank, 'A' | 'J' | 'Q' | 'K'>

/**
 * Pips are 46 units tall (19% of the 240-wide card) and drawn on the 24x24 suit grid, so the
 * drawing box is 46 units square. The ink inside it is narrower per suit (see SUIT_BOX).
 */
export const PIP_SIZE = 46

// The classic 3-column grid (design brief, Card anatomy). One row list so the table below reads
// as the brief's prose: columns at 78 / 120 / 162; rows derived from the pip band, which must
// span >= 185 of the 336-tall card: 240 + 23 - (96 - 23) = 190.
const [TOP, UPPER, LOWER, BOTTOM] = [96, 144, 192, 240]
const LEFT = 78
const CENTRE_X = 120
const RIGHT = 162
/** The seam between the upper and lower halves (midpoint of the four rows): 3, 5, 9 and 10. */
const SEAM = (UPPER + LOWER) / 2
/** 7's single pip sits between the top rows and the seam, not on the seam itself. */
const ABOVE_SEAM = (TOP + SEAM) / 2

/**
 * Pip centres per rank. Every coordinate is fixed here; the renderer never invents one.
 * Layouts are symmetric about the vertical axis, and 7 is the one rank whose extra pip sits above
 * the centre, which is the classic convention.
 */
export const PIP_LAYOUTS: Record<PipRank, readonly Pip[]> = {
  '2': [
    { x: CENTRE_X, y: TOP },
    { x: CENTRE_X, y: BOTTOM },
  ],
  '3': [
    { x: CENTRE_X, y: TOP },
    { x: CENTRE_X, y: SEAM },
    { x: CENTRE_X, y: BOTTOM },
  ],
  '4': [
    { x: LEFT, y: TOP },
    { x: RIGHT, y: TOP },
    { x: LEFT, y: BOTTOM },
    { x: RIGHT, y: BOTTOM },
  ],
  '5': [
    { x: LEFT, y: TOP },
    { x: RIGHT, y: TOP },
    { x: CENTRE_X, y: SEAM },
    { x: LEFT, y: BOTTOM },
    { x: RIGHT, y: BOTTOM },
  ],
  '6': [
    { x: LEFT, y: TOP },
    { x: LEFT, y: SEAM },
    { x: LEFT, y: BOTTOM },
    { x: RIGHT, y: TOP },
    { x: RIGHT, y: SEAM },
    { x: RIGHT, y: BOTTOM },
  ],
  '7': [
    { x: LEFT, y: TOP },
    { x: CENTRE_X, y: ABOVE_SEAM },
    { x: LEFT, y: SEAM },
    { x: LEFT, y: BOTTOM },
    { x: RIGHT, y: TOP },
    { x: RIGHT, y: SEAM },
    { x: RIGHT, y: BOTTOM },
  ],
  '8': [
    { x: LEFT, y: TOP },
    { x: CENTRE_X, y: UPPER },
    { x: CENTRE_X, y: LOWER },
    { x: LEFT, y: SEAM },
    { x: LEFT, y: BOTTOM },
    { x: RIGHT, y: TOP },
    { x: RIGHT, y: SEAM },
    { x: RIGHT, y: BOTTOM },
  ],
  '9': [
    { x: LEFT, y: TOP },
    { x: LEFT, y: UPPER },
    { x: LEFT, y: LOWER },
    { x: LEFT, y: BOTTOM },
    { x: CENTRE_X, y: SEAM },
    { x: RIGHT, y: TOP },
    { x: RIGHT, y: UPPER },
    { x: RIGHT, y: LOWER },
    { x: RIGHT, y: BOTTOM },
  ],
  '10': [
    { x: LEFT, y: TOP },
    { x: LEFT, y: UPPER },
    { x: LEFT, y: LOWER },
    { x: LEFT, y: BOTTOM },
    { x: CENTRE_X, y: UPPER },
    { x: CENTRE_X, y: LOWER },
    { x: RIGHT, y: TOP },
    { x: RIGHT, y: UPPER },
    { x: RIGHT, y: LOWER },
    { x: RIGHT, y: BOTTOM },
  ],
}
