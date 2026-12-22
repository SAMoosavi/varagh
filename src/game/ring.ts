import type { Card, Suit } from '../cards/types'
import type { Key } from '../i18n'

/** Wire seat order, shared by the four-seat ring. */
export type Seat = 'south' | 'east' | 'north' | 'west'
export const SEATS = ['south', 'east', 'north', 'west'] as const satisfies readonly Seat[]
export type Team = 'a' | 'b'
export const TEAMS = ['a', 'b'] as const satisfies readonly Team[]

/** The human's seat on the ring (the engine's `LOCAL`). */
export const LOCAL: Seat = 'south'

/** One seat's card inside a trick, in play order: the wire's `(Seat, Card)` tuple. */
export type PlayedCard = [Seat, Card]

/** The trick in progress. `null` on the wire while no card has been played: no leader, no led suit. */
export interface TrickView {
  led_by: Seat
  led_suit: Suit
  plays: PlayedCard[]
}

/** A finished trick: same plays, plus who took it. A different shape from `TrickView`, on purpose. */
export interface CompletedTrick {
  plays: PlayedCard[]
  winner: Seat
}

/**
 * Board layout facts, not rules: seats are positions on this table (AC-17), the human sits South
 * and plays with North, so south/north are the human's team. Labels are names because the board
 * mirrors in RTL and no seat label may encode a direction (design brief, Table).
 */
export const TEAM_OF: Record<Seat, Team> = {
  south: 'a',
  north: 'a',
  east: 'b',
  west: 'b',
}

export const NAME_OF: Record<Seat, Key> = {
  south: 'seat.you',
  north: 'seat.partner',
  east: 'seat.opponentRight',
  west: 'seat.opponentLeft',
}

/** Index into one of the wire's `[teamA, teamB]` pairs. */
export const ofTeam = (pair: readonly [number, number], team: Team): number =>
  pair[team === 'a' ? 0 : 1]

export const otherTeam = (team: Team): Team => (team === 'a' ? 'b' : 'a')
