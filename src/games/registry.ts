// Mirror of the Rust registry's per-game contract types (plan D1, T3): the one shared TS file
// allowed to name games (I1). `src/ipc/types.ts` keeps the envelope (`View`/`Turn`) and the flat
// `MatchView` the UI reads until T7 deletes the union.
import type { ComponentType, RefObject } from 'react'
import type { Card, Suit } from '../cards/types'
import type { Match } from '../game/useMatch'
import type { Locale } from '../i18n'
import type {
  Action,
  AuctionView,
  CompletedTrick,
  HandSummary,
  MatchView,
  PassDirection,
  Phase,
  Seat,
  Team,
  TrickView,
} from '../ipc/types'
import { shelem } from './shelem'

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

/** What a game's board receives from the Match shell. */
export interface GameBoardProps {
  match: Match
  view: MatchView
  /** AC-51: the shell focuses the pause control on Resume; the board renders it. */
  pauseRef: RefObject<HTMLButtonElement | null>
}

/** What a game's end screen receives from the Match shell. */
export interface GameEndProps {
  view: MatchView
  /** AC-48: the final-result sentence, spoken from this surface's status region. */
  announcement?: string | undefined
  onReplay: () => void
  onMenu: () => void
}

export interface GameHelpSection {
  id: string
  title: string
  body: string
}

export interface GameHelpTerm {
  /** Persian term and Latin gloss carry no translation; only the sense column is localised. */
  fa: string
  latin: string
  suit?: Suit
  sense: string
}

export interface GameHelp {
  /** The heading's id, as the Help index and the page's sections address it. */
  id: string
  title: string
  sections: readonly GameHelpSection[]
  vocabulary: readonly GameHelpTerm[]
}

/** The UI half of a game's registry entry (plan D6): the surfaces the shell renders, plus the
 *  game's own dictionary, merged into `DICTS` by `src/i18n`. */
export interface GameUI {
  Board: ComponentType<GameBoardProps>
  End: ComponentType<GameEndProps>
  /** One sentence for a view transition, or null when nothing worth saying happened (AC-48). */
  announce: (previous: MatchView, next: MatchView, locale: Locale) => string | null
  help: GameHelp
  i18n: { en: Readonly<Record<string, string>>; fa: Readonly<Record<string, string>> }
}

/** One line per extracted game; a game with no entry yet still renders through `legacy/`. */
export const REGISTRY = { shelem } satisfies Partial<Record<GameId, GameUI>>

/** The union of every registered game's string keys, so `t()` accepts them. */
export type GameKey = {
  [G in keyof typeof REGISTRY]: keyof (typeof REGISTRY)[G]['i18n']['en']
}[keyof typeof REGISTRY]

export const gameUI = (id: GameId): GameUI | undefined =>
  (REGISTRY as Partial<Record<GameId, GameUI>>)[id]
