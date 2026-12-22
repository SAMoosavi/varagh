import type { Key } from '../i18n'
import type { Seat, Team } from '../ipc/types'

/** Wire seat order, shared by the four-seat ring and the legacy boards. */
export const SEATS = ['south', 'east', 'north', 'west'] as const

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
