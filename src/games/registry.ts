// Mirror of the Rust registry's per-game contract types (plan D1, T3): the one shared TS file
// allowed to name games (I1). `src/ipc/types.ts` keeps the envelope (`View`/`Turn`) and the flat
// `MatchView` the UI reads until T7 deletes the union.
import type { ComponentType, RefObject } from 'react'
import type { Card, Suit } from '../cards/types'
import type { Match } from '../game/useMatch'
import type { Key, Locale } from '../i18n'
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
import { announcementOf as bidelAnnounce } from './bidel/announce'
import { BidelBoard } from './bidel/BidelBoard'
import { MatchEnd as BidelMatchEnd } from './bidel/End'
import { help as bidelHelp } from './bidel/help'
import { en as bidelEn, fa as bidelFa } from './bidel/i18n'
import { announcementOf as hokmAnnounce } from './hokm/announce'
import { Board as HokmBoard } from './hokm/Board'
import { help as hokmHelp } from './hokm/help'
import { en as hokmEn, fa as hokmFa } from './hokm/i18n'
import { MatchEnd as HokmMatchEnd } from './hokm/MatchEnd'
import { announcementOf as shelemAnnounce } from './shelem/announce'
import { Board as ShelemBoard } from './shelem/Board'
import { End as ShelemMatchEnd } from './shelem/End'
import { help as shelemHelp } from './shelem/help'
import { en as shelemEn, fa as shelemFa } from './shelem/i18n'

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

/** One Help prose section (AC-13): ids anchor the page, titles and bodies are dictionary keys. */
export interface HelpSection {
  id: string
  title: Key
  body: Key
}

/** One vocabulary row: Persian term and Latin gloss carry no translation; only the sense does. */
export interface HelpVocabularyRow {
  fa: string
  latin: string
  suit?: Suit
  sense: Key
}

/** A game's Help content: its prose group plus the rows it adds to the vocabulary table. */
export interface GameHelp {
  id: string
  title: Key
  sections: ReadonlyArray<HelpSection>
  vocabulary: ReadonlyArray<HelpVocabularyRow>
}

export interface BoardProps {
  match: Match
  view: MatchView
  pauseRef: RefObject<HTMLButtonElement | null>
}

export interface GameEndProps {
  view: MatchView
  announcement?: string | undefined
  onReplay: () => void
  onMenu: () => void
}

/** One UI entry (plan D6): what the shell and Help need for a game, in one place. */
export interface GameEntry {
  id: GameId
  nameKey: Key
  Board: ComponentType<BoardProps>
  MatchEnd: ComponentType<GameEndProps>
  announce: (previous: MatchView, next: MatchView, locale: Locale) => string | null
  help: GameHelp
  i18n: { en: Record<string, string>; fa: Record<string, string> }
}

// Every game owns its board, end screen, announcements, Help and strings; no game has a legacy
// fallback any more.
export const REGISTRY: Record<GameId, GameEntry> = {
  hokm: {
    id: 'hokm',
    nameKey: 'game.hokm',
    Board: HokmBoard,
    MatchEnd: HokmMatchEnd,
    announce: hokmAnnounce,
    help: hokmHelp,
    i18n: { en: hokmEn, fa: hokmFa },
  },
  shelem: {
    id: 'shelem',
    nameKey: 'game.shelem',
    Board: ShelemBoard,
    MatchEnd: ShelemMatchEnd,
    announce: shelemAnnounce,
    help: shelemHelp,
    i18n: { en: shelemEn, fa: shelemFa },
  },
  bidel: {
    id: 'bidel',
    nameKey: 'game.bidel',
    Board: BidelBoard,
    MatchEnd: BidelMatchEnd,
    announce: bidelAnnounce,
    help: bidelHelp,
    i18n: { en: bidelEn, fa: bidelFa },
  },
}
