// Mirror of the Rust wire contract (`api.rs`, plan D2): the shared envelope only. Per-game
// payload and action unions live in `src/games/registry.ts`, tagged by registry id.
// `src/test/contract.test.ts` pins this file to `contract/fixture.json`, which the Rust side
// regenerates, so a field or enum rename on either side fails `pnpm test`.
import type { AnyAction, AnyState, GameId } from '../games/registry'

export type Difficulty = 'easy' | 'normal' | 'hard'
/** Who owes the next decision (plan D1): the envelope's `turn`. */
export type Turn = 'human' | 'bot' | 'idle'

/** One game's payload, internally tagged by registry id (`state` is the envelope's one game field). */
export interface View {
  seq: number
  turn: Turn
  difficulty: Difficulty
  state: AnyState
}

export interface BotTurn {
  action: AnyAction
  think_ms: number
  level: Difficulty
}

export interface Response {
  view: View
  /** Only a `bot_turn` request reports one: the move to present after `think_ms`. */
  bot: BotTurn | null
}

/** The actor is never on the wire: the engine derives it from state (plan D2, AC-23). */
export type Request =
  /** `seed` is a u64 on the wire: JS loses precision above 2^53, so only null (clock seed) is used. */
  | { type: 'start_match'; game: GameId; seed: number | null; difficulty: Difficulty }
  | { type: 'act'; seq: number; action: AnyAction }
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
export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const satisfies readonly Difficulty[]
export const TURNS = ['human', 'bot', 'idle'] as const satisfies readonly Turn[]
export const ENGINE_ERRORS = [
  'no_match',
  'wrong_phase',
  'stale_seq',
  'illegal_card',
  'illegal_bid',
] as const satisfies readonly EngineError[]
