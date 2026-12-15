import type { Response } from '../ipc/types'

/**
 * One `Response` shaped exactly as the engine emits it (`contract/fixture.json` is the authority).
 * Shared by the wire-shape and client tests so a change to the mirror is made once.
 */
export const SAMPLE_RESPONSE: Response = {
  view: {
    seq: 3,
    phase: 'playing',
    game: 'hokm',
    you: 'south',
    difficulty: 'normal',
    target: 7,
    scores: [2, 1],
    hand_no: 1,
    hakem: 'south',
    dealer: 'north',
    trump: 'hearts',
    current: 'east',
    trick: {
      led_by: 'east',
      led_suit: 'spades',
      plays: [['east', { rank: '7', suit: 'spades' }]],
    },
    last_trick: {
      plays: [
        ['north', { rank: 'A', suit: 'clubs' }],
        ['west', { rank: '5', suit: 'clubs' }],
        ['south', { rank: '2', suit: 'clubs' }],
        ['east', { rank: '9', suit: 'clubs' }],
      ],
      winner: 'north',
    },
    your_hand: [
      { rank: 'A', suit: 'hearts' },
      { rank: '10', suit: 'diamonds' },
    ],
    legal: [{ rank: 'A', suit: 'hearts' }],
    hand_counts: [11, 12, 12, 12],
    tricks_won: [1, 0],
    last_hand: null,
    auction: null,
    winner: null,
    bidel_winner: null,
    penalties: [0, 0, 0, 0],
    hearts_broken: false,
    first_trick: false,
    pass_direction: null,
  },
  bot: null,
}
