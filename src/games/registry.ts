// Mirror of the Rust registry's per-game contract types (plan D1, T3): the one shared TS file
// allowed to name games (I1). `src/ipc/types.ts` keeps the envelope (`View`/`Turn`) and the flat
// `MatchView` the UI reads until T7 deletes the union.
import type { ReactNode, RefObject } from 'react'
import type { Card, Suit } from '../cards/types'
import type { Match } from '../game/useMatch'
import { hasLiveHand } from '../game/keepAwake'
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
import { announcementOf as bidelAnnouncementOf } from './bidel/announce'
import { BidelBoard } from './bidel/BidelBoard'
import { MatchEnd as BidelMatchEnd } from './bidel/End'
import { bidelHelp } from './bidel/help'
import { en as bidelEn, fa as bidelFa } from './bidel/i18n'
import { announcementOf as legacyAnnouncementOf } from './legacy/announce'
import { LegacyBoard } from './legacy/LegacyBoard'
import { MatchEnd as LegacyMatchEnd } from './legacy/MatchEnd'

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

export interface HelpSection {
  id: string
  title: string
  body: string
}

export interface HelpGroup {
  id: string
  title: string
  sections: readonly HelpSection[]
}

export interface HelpVocabRow {
  fa: string
  latin: string
  suit?: Suit
  sense: string
}

export interface GameHelp {
  group: HelpGroup
  vocab: readonly HelpVocabRow[]
}

export interface GameEntry {
  id: GameId
  nameKey: string
  seats: number[] | null
  levels: 'three' | 'none'
  Board: (props: {
    match: Match
    view: MatchView
    pauseRef: RefObject<HTMLButtonElement | null>
  }) => ReactNode
  End: (props: {
    view: MatchView
    announcement?: string | undefined
    onReplay: () => void
    onMenu: () => void
  }) => ReactNode
  announce: (previous: MatchView, next: MatchView, locale: 'en' | 'fa') => string | null
  isLive: (view: MatchView) => boolean
  help: GameHelp | null
  i18n: { en: Record<string, string>; fa: Record<string, string> }
}

// Hokm and Shelem keep their strings in the base dictionary until their own extractions land.
const NO_GAME_I18N = { en: {}, fa: {} }

export const REGISTRY = {
  hokm: {
    id: 'hokm',
    nameKey: 'game.hokm',
    seats: [4],
    levels: 'three',
    Board: LegacyBoard,
    End: LegacyMatchEnd,
    announce: legacyAnnouncementOf,
    isLive: hasLiveHand,
    help: null,
    i18n: NO_GAME_I18N,
  },
  shelem: {
    id: 'shelem',
    nameKey: 'game.shelem',
    seats: [4],
    levels: 'three',
    Board: LegacyBoard,
    End: LegacyMatchEnd,
    announce: legacyAnnouncementOf,
    isLive: hasLiveHand,
    help: null,
    i18n: NO_GAME_I18N,
  },
  bidel: {
    id: 'bidel',
    nameKey: 'game.bidel',
    seats: [4],
    levels: 'three',
    Board: BidelBoard,
    End: BidelMatchEnd,
    announce: bidelAnnouncementOf,
    isLive: (view) =>
      view.phase === 'passing' || view.phase === 'playing' || view.phase === 'hand_complete',
    help: bidelHelp,
    i18n: { en: bidelEn, fa: bidelFa },
  },
} satisfies Record<GameId, GameEntry>
