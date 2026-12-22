// Mirror of `crates/hokm-engine/src/api.rs` (plan D2). Enum values are the exact strings serde
// emits; `src/test/contract.test.ts` pins this file to `contract/fixture.json`, which the Rust
// side regenerates, so a field or enum rename on either side fails `pnpm test`.
import type { Card, Suit } from '../cards/types'
import { GAME_IDS } from '../games/registry'
import type { AnyState, GameId } from '../games/registry'

export type Seat = 'south' | 'east' | 'north' | 'west'
export type Team = 'a' | 'b'
export type Difficulty = 'easy' | 'normal' | 'hard'
export type Game = GameId
/** Who owes the next decision (plan D1): the envelope's `turn`. */
export type Turn = 'human' | 'bot' | 'idle'
/** Bidel's pass direction (AC-3), the engine's cycle rather than one the board re-derives. */
export type PassDirection = 'right' | 'left' | 'across'
export type Phase =
  | 'trump_call'
  | 'auction'
  | 'passing'
  | 'discard'
  | 'playing'
  | 'hand_complete'
  | 'match_complete'
export type Kot = 'kot' | 'hakem_koti'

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

/** A seat and the value it offered: the best bid and its holder in one typed pair (AC-10). */
export interface Bid {
  seat: Seat
  amount: number
}

/** The public auction, present for Shelem from the first deal until the hand ends. */
export interface AuctionView {
  /** The best bid so far; `null` until the first bid. Never re-derived by the UI. */
  high: Bid | null
  /** Each seat's last value offered, in wire order: south, east, north, west. */
  bids: [number | null, number | null, number | null, number | null]
  /** Seats that passed, which is final (AC-10). */
  passed: [boolean, boolean, boolean, boolean]
  /** The complete legal set for the seat on turn, exactly (AC-9). */
  legal_bids: number[]
  /** False only for the fourth seat when the three before it passed with no bid (AC-12). */
  may_pass: boolean
  declarer: Seat | null
}

/** One Shelem hand's breakdown (AC-25): numbers only, so no card can leak here. */
export interface ShelemHand {
  declarer: Seat
  bid: number
  card_points: [number, number]
  trick_points: [number, number]
  made: boolean
  slam: boolean
}

/** One Bidel hand's breakdown: four seats and the moon, numbers only (AC-10, AC-11). */
export interface BidelHand {
  /** Penalty points this hand, one per seat in wire order; the moon rule replaces them. */
  penalty: [number, number, number, number]
  /** The seat that took all 26, or `null`. */
  moon: Seat | null
}

/** One hand's public result (AC-19, AC-20, AC-25); arrays are `[teamA, teamB]`. */
export interface HandSummary {
  hand_no: number
  tricks: [number, number]
  points: [number, number]
  /** Hokm's kot label; `null` in Shelem. */
  kot: Kot | null
  /** Hokm's next caller; `null` in Shelem, which rotates the dealer instead. */
  next_hakem: Seat | null
  next_dealer: Seat
  /** Present in Shelem, `null` in Hokm. */
  shelem: ShelemHand | null
  /** Present in Bidel, `null` in the team games. */
  bidel: BidelHand | null
}

export interface MatchView {
  seq: number
  phase: Phase
  /** Which game this view belongs to: the renderer picks surfaces, never rules. */
  game: Game
  you: Seat
  difficulty: Difficulty
  target: number
  /** The team score, `[team A, team B]`. Bidel has no teams and leaves this zero. */
  scores: [number, number]
  hand_no: number
  /** Hokm's hâkem; `null` in Shelem, which has a declarer in `auction` instead. */
  hakem: Seat | null
  dealer: Seat
  trump: Suit | null
  current: Seat
  trick: TrickView | null
  last_trick: CompletedTrick | null
  your_hand: Card[]
  /** Empty unless this view belongs to the seat on turn; the UI never re-derives it (AC-15). */
  legal: Card[]
  /** Cards still held, one per seat in wire order: south, east, north, west (`seat as usize`). */
  hand_counts: [number, number, number, number]
  tricks_won: [number, number]
  last_hand: HandSummary | null
  /** Present for Shelem from the deal until the hand ends; `null` in Hokm. */
  auction: AuctionView | null
  winner: Team | null
  /** Bidel's match winner by seat; `null` in Hokm/Shelem and at a drawn Bidel match. */
  bidel_winner: Seat | null
  /** Bidel's per-seat score, one per seat in wire order: 0 at the deal, counting down, −100 loses.
   *  Zeros in Hokm and Shelem. */
  penalties: [number, number, number, number]
  /** Bidel: a heart has gone off-suit, so a heart may be led (AC-8). Always false in Hokm/Shelem. */
  hearts_broken: boolean
  /** Bidel: from the deal until the first trick is complete, no heart and no Q♠ may be played (AC-7). */
  first_trick: boolean
  /** Bidel's pass direction this hand; `null` on the hand that does not pass and in Hokm/Shelem. */
  pass_direction: PassDirection | null
}

export interface BotTurn {
  seat: Seat
  action: Action
  think_ms: number
  level: Difficulty
}

export interface Response {
  view: MatchView
  /** Only a `bot_turn` request reports one: the move to present after `think_ms`. */
  bot: BotTurn | null
}

/**
 * The envelope beside the flat view (plan D1, T3): one game-specific field, `state`, tagged by
 * registry id. `Response.view` stays the flat `MatchView` until T7 deletes the union.
 */
export interface View {
  seq: number
  turn: Turn
  difficulty: Difficulty
  state: AnyState
}

export type Action =
  | { type: 'call_trump'; suit: Suit }
  | { type: 'bid'; amount: number }
  | { type: 'pass' }
  | { type: 'discard'; cards: [Card, Card, Card, Card] }
  | { type: 'pass_cards'; cards: [Card, Card, Card] }
  | { type: 'play_card'; card: Card }
  | { type: 'begin_next_hand' }

/** The actor is never on the wire: the engine derives it from state (plan D2, AC-23). */
export type Request =
  /** `seed` is a u64 on the wire: JS loses precision above 2^53, so only null (clock seed) is used. */
  | { type: 'start_match'; game: Game; seed: number | null; difficulty: Difficulty }
  | { type: 'act'; seq: number; action: Action }
  | { type: 'bot_turn' }
  | { type: 'view' }

export type EngineError =
  | 'no_match'
  | 'wrong_phase'
  | 'stale_seq'
  | 'illegal_card'
  | 'illegal_bid'
export const REQUESTS = [
  'start_match',
  'act',
  'bot_turn',
  'view',
] as const satisfies readonly Request['type'][]

// Runtime domain lists, so the contract test can reject a wire value this file does not model.
export const GAMES = GAME_IDS satisfies readonly Game[]
export const PHASES = [
  'trump_call',
  'auction',
  'passing',
  'discard',
  'playing',
  'hand_complete',
  'match_complete',
] as const satisfies readonly Phase[]
export const SEATS = ['south', 'east', 'north', 'west'] as const satisfies readonly Seat[]
export const PASS_DIRECTIONS = ['right', 'left', 'across'] as const satisfies readonly PassDirection[]
export const TEAMS = ['a', 'b'] as const satisfies readonly Team[]
export const KOTS = ['kot', 'hakem_koti'] as const satisfies readonly Kot[]
export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const satisfies readonly Difficulty[]
export const ACTIONS = [
  'call_trump',
  'bid',
  'pass',
  'discard',
  'pass_cards',
  'play_card',
  'begin_next_hand',
] as const satisfies readonly Action['type'][]
export const ENGINE_ERRORS = [
  'no_match',
  'wrong_phase',
  'stale_seq',
  'illegal_card',
  'illegal_bid',
] as const satisfies readonly EngineError[]
