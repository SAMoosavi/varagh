// Mirror of `crates/hokm-engine/src/api.rs` (plan D2). Enum values are the exact
// strings serde emits; `src/test/wire.test.ts` pins the shape on the TS side.

export type Seat = 'south' | 'east' | 'north' | 'west'
export type Difficulty = 'easy' | 'normal' | 'hard'
export type Phase = 'trump_call' | 'playing' | 'hand_complete' | 'match_complete'

export type MatchView = {
  seq: number
  phase: Phase
  you: Seat
  difficulty: Difficulty
  target: number
  scores: [number, number]
}

export type Response = { view: MatchView }

export type Request =
  | { type: 'start_match'; seed: number | null; difficulty: Difficulty }
  | { type: 'view' }

export type EngineError = 'no_match'
