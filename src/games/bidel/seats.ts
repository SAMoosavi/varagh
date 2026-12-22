import type { Seat } from '../../game/ring'

/** Bidel's four-seat wire order, local to the game so its board adds no runtime import to the envelope. */
export const SEAT_ORDER = ['south', 'east', 'north', 'west'] as const satisfies readonly Seat[]
