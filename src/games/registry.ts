// Mirror of the Rust registry's per-game contract types (plan D1, T3): the one shared TS file
// allowed to name games (I1). `src/ipc/types.ts` keeps the envelope (`View`/`Turn`) and this file
// owns every payload, action and hand-summary type, tagged by registry id.
import type { ComponentType, RefObject } from 'react'
import type { Card, Suit } from '../cards/types'
import type { CompletedTrick, Seat, Team, TrickView } from '../game/ring'
import type { Match } from '../game/useMatch'
import type { Key, Locale } from '../i18n'
import type { View } from '../ipc/types'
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
import { announcementOf as pasurAnnounce } from './pasur/announce'
import { Board as PasurBoard } from './pasur/Board'
import { MatchEnd as PasurMatchEnd } from './pasur/End'
import { help as pasurHelp } from './pasur/help'
import { en as pasurEn, fa as pasurFa } from './pasur/i18n'

/** Registry ids, in menu order; the Rust `Game` enum is the wire authority. */
export const GAME_IDS = ['hokm', 'shelem', 'bidel', 'pasur'] as const
export type GameId = (typeof GAME_IDS)[number]
/** The fresh-profile default, named here so the shared menu never names a game. */
export const DEFAULT_GAME: GameId = 'hokm'

// --- Hokm -----------------------------------------------------------------------------------

export type HokmPhase = 'trump_call' | 'playing' | 'hand_complete' | 'match_complete'
export type Kot = 'kot' | 'hakem_koti'

/** One Hokm hand's public result (mirror of `hokm::HandSummary`). */
export interface HokmHandSummary {
  hand_no: number
  tricks: [number, number]
  points: [number, number]
  kot: Kot | null
  next_hakem: Seat
  next_dealer: Seat
}

/** Hokm's board state (mirror of `hokm::View`): the fields only Hokm uses. */
export interface HokmState {
  phase: HokmPhase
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
  last_hand: HokmHandSummary | null
  winner: Team | null
}

export type HokmAction =
  | { type: 'call_trump'; suit: Suit }
  | { type: 'play_card'; card: Card }
  | { type: 'begin_next_hand' }

// --- Shelem ---------------------------------------------------------------------------------

export type ShelemPhase = 'auction' | 'discard' | 'playing' | 'hand_complete' | 'match_complete'

/** A seat and the value it offered: the best bid and its holder in one typed pair (AC-10). */
export interface Bid {
  seat: Seat
  amount: number
}

/** The public auction, present from the first deal until the hand ends (mirror of `shelem::AuctionView`). */
export interface AuctionView {
  high: Bid | null
  bids: [number | null, number | null, number | null, number | null]
  passed: [boolean, boolean, boolean, boolean]
  legal_bids: number[]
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

/** One Shelem hand's public result (mirror of `shelem::HandSummary`). */
export interface ShelemHandSummary {
  hand_no: number
  tricks: [number, number]
  points: [number, number]
  next_dealer: Seat
  shelem: ShelemHand
}

/** Shelem's board state (mirror of `shelem::View`): the auction from the deal to the hand end. */
export interface ShelemState {
  phase: ShelemPhase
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
  last_hand: ShelemHandSummary | null
  auction: AuctionView
  winner: Team | null
}

export type ShelemAction =
  | { type: 'bid'; amount: number }
  | { type: 'pass' }
  | { type: 'discard'; cards: [Card, Card, Card, Card] }
  | { type: 'play_card'; card: Card }
  | { type: 'begin_next_hand' }

// --- Bidel ----------------------------------------------------------------------------------

export type BidelPhase = 'passing' | 'playing' | 'hand_complete' | 'match_complete'
/** Bidel's pass direction (AC-3), the engine's cycle rather than one the board re-derives. */
export type PassDirection = 'right' | 'left' | 'across'

/** One Bidel hand's breakdown (AC-10, AC-11): four seats and the moon, numbers only. */
export interface BidelHand {
  penalty: [number, number, number, number]
  moon: Seat | null
}

/** One Bidel hand's public result (mirror of `bidel::HandSummary`). */
export interface BidelHandSummary {
  hand_no: number
  next_dealer: Seat
  bidel: BidelHand
}

/** Bidel's board state (mirror of `bidel::View`): four per-seat scores and the two flags. */
export interface BidelState {
  phase: BidelPhase
  target: number
  hand_no: number
  dealer: Seat
  current: Seat
  trick: TrickView | null
  last_trick: CompletedTrick | null
  your_hand: Card[]
  legal: Card[]
  hand_counts: [number, number, number, number]
  last_hand: BidelHandSummary | null
  penalties: [number, number, number, number]
  bidel_winner: Seat | null
  hearts_broken: boolean
  first_trick: boolean
  pass_direction: PassDirection | null
}

export type BidelAction =
  | { type: 'pass_cards'; cards: [Card, Card, Card] }
  | { type: 'play_card'; card: Card }
  | { type: 'begin_next_hand' }

// --- Pasur ----------------------------------------------------------------------------------

/** Pasur's phases: a live deal, the deal result, or the match end. */
export type PasurPhase = 'playing' | 'deal_complete' | 'match_complete'
/** Why a table clear did not score a sur (mirror of `pasur::rules::NoSur`). */
export type NoSur = 'jack' | 'last'

/** One legal play: a card and the table subset it must capture (empty means it stays). */
export interface LegalMove {
  card: Card
  take: Card[]
}

/** One seat's deal breakdown (mirror of `pasur::scoring::DealScore`). */
export interface DealScore {
  clubs: number
  club_points: number
  aces: number
  jacks: number
  two_club_points: number
  ten_diamond_points: number
  surs: number
  sur_points: number
  total: number
  cards: number
}

/** One Pasur deal's public result (mirror of `pasur::view::DealSummary`). */
export interface DealSummary {
  hand_no: number
  scores: [DealScore, DealScore]
  totals: [number, number]
  next_first: number
}

/** What the last action did in public (mirror of `pasur::view::LastAction`). */
export interface LastAction {
  seat: number
  card: Card
  take: Card[]
  sur: boolean
  no_sur: NoSur | null
  sweep: Card[]
  sweeper: number | null
  dealt: boolean
}

/** Pasur's board state (mirror of `pasur::View`): two game-local seats, never the trick ring. */
export interface PasurState {
  phase: PasurPhase
  target: number
  hand_no: number
  current: number
  table: Card[]
  deck_count: number
  hand_counts: [number, number]
  pile_counts: [number, number]
  surs: [number, number]
  scores: [number, number]
  your_hand: Card[]
  legal: LegalMove[]
  last_action: LastAction | null
  last_deal: DealSummary | null
  winner: number | null
}

export type PasurAction =
  | { type: 'play_card'; card: Card; take: Card[] }
  | { type: 'begin_next_deal' }

// --- Unions ---------------------------------------------------------------------------------

/** The envelope's `state`: internally tagged by registry id, payload flattened beside `game`. */
export type AnyState =
  | ({ game: 'hokm' } & HokmState)
  | ({ game: 'shelem' } & ShelemState)
  | ({ game: 'bidel' } & BidelState)
  | ({ game: 'pasur' } & PasurState)

/** The registry-tagged action (plan D1): adjacent-tagged `{ game, action }`. */
export type AnyAction =
  | { game: 'hokm'; action: HokmAction }
  | { game: 'shelem'; action: ShelemAction }
  | { game: 'bidel'; action: BidelAction }
  | { game: 'pasur'; action: PasurAction }

// Runtime domain lists, so the contract test can reject a wire value this file does not model.
export const PHASES = [
  'trump_call',
  'auction',
  'passing',
  'discard',
  'playing',
  'deal_complete',
  'hand_complete',
  'match_complete',
] as const satisfies readonly (HokmPhase | ShelemPhase | BidelPhase | PasurPhase)[]
export const ACTIONS = [
  'call_trump',
  'bid',
  'pass',
  'discard',
  'pass_cards',
  'play_card',
  'begin_next_hand',
  'begin_next_deal',
] as const satisfies readonly (
  | HokmAction['type']
  | ShelemAction['type']
  | BidelAction['type']
  | PasurAction['type']
)[]
export const KOTS = ['kot', 'hakem_koti'] as const satisfies readonly Kot[]
export const PASS_DIRECTIONS = ['right', 'left', 'across'] as const satisfies readonly PassDirection[]
export const NO_SURS = ['jack', 'last'] as const satisfies readonly NoSur[]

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
  view: View
  pauseRef: RefObject<HTMLButtonElement | null>
}

export interface GameEndProps {
  view: View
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
  announce: (previous: View, next: View, locale: Locale) => string | null
  /** AC-38: true while the board shows a hand (every phase but the end screen). */
  isLive: (state: AnyState) => boolean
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
    isLive: (state) => state.game === 'hokm' && state.phase !== 'match_complete',
    help: hokmHelp,
    i18n: { en: hokmEn, fa: hokmFa },
  },
  shelem: {
    id: 'shelem',
    nameKey: 'game.shelem',
    Board: ShelemBoard,
    MatchEnd: ShelemMatchEnd,
    announce: shelemAnnounce,
    isLive: (state) => state.game === 'shelem' && state.phase !== 'match_complete',
    help: shelemHelp,
    i18n: { en: shelemEn, fa: shelemFa },
  },
  bidel: {
    id: 'bidel',
    nameKey: 'game.bidel',
    Board: BidelBoard,
    MatchEnd: BidelMatchEnd,
    announce: bidelAnnounce,
    isLive: (state) => state.game === 'bidel' && state.phase !== 'match_complete',
    help: bidelHelp,
    i18n: { en: bidelEn, fa: bidelFa },
  },
  pasur: {
    id: 'pasur',
    nameKey: 'game.pasur',
    Board: PasurBoard,
    MatchEnd: PasurMatchEnd,
    announce: pasurAnnounce,
    isLive: (state) => state.game === 'pasur' && state.phase !== 'match_complete',
    help: pasurHelp,
    i18n: { en: pasurEn, fa: pasurFa },
  },
}
