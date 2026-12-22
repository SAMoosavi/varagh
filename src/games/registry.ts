// Mirror of the Rust registry's per-game contract types (plan D1, T3): the one shared TS file
// allowed to name games (I1). `src/ipc/types.ts` keeps the envelope (`View`/`Turn`) and the flat
// `MatchView` the UI reads until T7 deletes the union.
import type { Card, Suit } from '../cards/types'
import type {
  Action,
  AuctionView,
  CompletedTrick,
  HandSummary,
  PassDirection,
  Phase,
  Seat,
  Team,
  TrickView,
} from '../ipc/types'

/** Registry ids, in menu order; the Rust `Game` enum is the wire authority. */
export const GAME_IDS = ['hokm', 'shelem', 'bidel'] as const
export type GameId = (typeof GAME_IDS)[number]

/** Hokm's board state (mirror of `hokm::View`): the fields only Hokm uses. */
export interface HokmState {
  phase: Phase
  target: number
  scores: [number, number]
  hand_no: number
  hakem: Seat
  dealer: Seat
  trump: Suit | null
  current: Seat
  trick: TrickView | null
  last_trick: CompletedTrick | null
  your_hand: Card[]
  legal: Card[]
  hand_counts: [number, number, number, number]
  tricks_won: [number, number]
  last_hand: HandSummary | null
  winner: Team | null
}

/** Shelem's board state (mirror of `shelem::View`): the auction from the deal to the hand end. */
export interface ShelemState {
  phase: Phase
  target: number
  scores: [number, number]
  hand_no: number
  dealer: Seat
  trump: Suit | null
  current: Seat
  trick: TrickView | null
  last_trick: CompletedTrick | null
  your_hand: Card[]
  legal: Card[]
  hand_counts: [number, number, number, number]
  tricks_won: [number, number]
  last_hand: HandSummary | null
  auction: AuctionView
  winner: Team | null
}

/** Bidel's board state (mirror of `bidel::View`): four per-seat scores and the two flags. */
export interface BidelState {
  phase: Phase
  target: number
  hand_no: number
  dealer: Seat
  current: Seat
  trick: TrickView | null
  last_trick: CompletedTrick | null
  your_hand: Card[]
  legal: Card[]
  hand_counts: [number, number, number, number]
  last_hand: HandSummary | null
  penalties: [number, number, number, number]
  bidel_winner: Seat | null
  hearts_broken: boolean
  first_trick: boolean
  pass_direction: PassDirection | null
}

/** The envelope's `state`: internally tagged by registry id, payload flattened beside `game`. */
export type AnyState =
  | ({ game: 'hokm' } & HokmState)
  | ({ game: 'shelem' } & ShelemState)
  | ({ game: 'bidel' } & BidelState)

/** The registry-tagged action (plan D1): adjacent-tagged `{ game, action }`. */
export type AnyAction =
  | { game: 'hokm'; action: Action }
  | { game: 'shelem'; action: Action }
  | { game: 'bidel'; action: Action }
