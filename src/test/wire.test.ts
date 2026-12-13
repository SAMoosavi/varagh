import { describe, expect, it } from 'vitest'
import type { Request, Response } from '../ipc/types'

// Pins the TS mirror to the JSON `crates/hokm-engine/src/api.rs` actually emits
// (see `wire_shape_matches_the_typescript_mirror` in that file).
const startMatch: Request = { type: 'start_match', seed: null, difficulty: 'normal' }
const viewDone: Request = { type: 'view' }
const response: Response = {
  view: {
    seq: 0,
    phase: 'trump_call',
    you: 'south',
    difficulty: 'normal',
    target: 7,
    scores: [0, 0],
  },
}

describe('engine wire shape', () => {
  it('sends requests in the tagged form the Rust enum deserialises', () => {
    expect(JSON.parse(JSON.stringify(startMatch))).toEqual({
      type: 'start_match',
      seed: null,
      difficulty: 'normal',
    })
    expect(JSON.parse(JSON.stringify(viewDone))).toEqual({ type: 'view' })
  })

  it('has exactly the MatchView keys the Rust struct serialises', () => {
    expect(Object.keys(response.view).sort()).toEqual([
      'difficulty',
      'phase',
      'scores',
      'seq',
      'target',
      'you',
    ])
    expect(JSON.parse(JSON.stringify(response))).toEqual({ view: response.view })
  })
})
