import { describe, expect, it } from 'vitest'
import type { Request, Response } from '../ipc/types'
import { SAMPLE_RESPONSE } from './sample'

// Pins the TS mirror to the JSON `crates/hokm-engine/src/api.rs` actually emits, field by field
// (see `wire_shape_matches_the_typescript_mirror` in that file). `contract.test.ts` pins the whole
// scripted match; this file is the hand-written request forms and the exact key set.
const startMatch: Request = { type: 'start_match', game: 'hokm', seed: null, difficulty: 'normal' }
const act: Request = {
  type: 'act',
  seq: 3,
  action: { type: 'play_card', card: { rank: 'A', suit: 'hearts' } },
}
const viewDone: Request = { type: 'view' }
const response: Response = SAMPLE_RESPONSE

describe('engine wire shape', () => {
  it('sends requests in the tagged form the Rust enum deserialises', () => {
    expect(JSON.parse(JSON.stringify(startMatch))).toEqual({
      type: 'start_match',
      game: 'hokm',
      seed: null,
      difficulty: 'normal',
    })
    expect(JSON.parse(JSON.stringify(act))).toEqual({
      type: 'act',
      seq: 3,
      action: { type: 'play_card', card: { rank: 'A', suit: 'hearts' } },
    })
    expect(JSON.parse(JSON.stringify({ type: 'begin_next_hand' }))).toEqual({
      type: 'begin_next_hand',
    })
    expect(JSON.parse(JSON.stringify(viewDone))).toEqual({ type: 'view' })
  })

  it('has exactly the MatchView keys the Rust struct serialises', () => {
    expect(Object.keys(response.view).sort()).toEqual([
      'auction',
      'bidel_winner',
      'current',
      'dealer',
      'difficulty',
      'first_trick',
      'game',
      'hakem',
      'hand_counts',
      'hand_no',
      'hearts_broken',
      'last_hand',
      'last_trick',
      'legal',
      'pass_direction',
      'penalties',
      'phase',
      'scores',
      'seq',
      'target',
      'trick',
      'tricks_won',
      'trump',
      'winner',
      'you',
      'your_hand',
    ])
    expect(JSON.parse(JSON.stringify(response))).toEqual(response)
  })
})
