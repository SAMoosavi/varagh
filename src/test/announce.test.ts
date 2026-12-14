import { describe, expect, it, vi } from 'vitest'
import type { MatchView } from '../ipc/types'

// announce.ts reaches i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { announcementOf } = await import('../game/announce')

const view = (over: Partial<MatchView> = {}): MatchView => ({
  seq: 1,
  phase: 'playing',
  game: 'hokm',
  you: 'south',
  difficulty: 'easy',
  target: 7,
  scores: [0, 0],
  hand_no: 1,
  hakem: 'south',
  dealer: 'south',
  trump: 'hearts',
  current: 'south',
  trick: null,
  last_trick: null,
  your_hand: [],
  legal: [],
  hand_counts: [13, 13, 13, 13],
  tricks_won: [0, 0],
  last_hand: null,
  auction: null,
  winner: null,
  ...over,
})

describe('live announcements (AC-48)', () => {
  it('says the trump once, in the current language', () => {
    expect(announcementOf(view({ trump: null }), view({ trump: 'hearts' }), 'en')).toBe(
      'Trump is Hearts.',
    )
  })

  it('says whose turn it is when it becomes yours', () => {
    const before = view({ current: 'east' })
    expect(announcementOf(before, view({ current: 'south' }), 'en')).toBe('Your turn.')
  })

  it('names the trick winner, the side and the running count', () => {
    const before = view({ trick: { led_by: 'south', led_suit: 'clubs', plays: [] } })
    const after = view({
      trick: null,
      last_trick: {
        plays: [
          ['north', { rank: 'A', suit: 'clubs' }],
          ['west', { rank: '5', suit: 'clubs' }],
          ['south', { rank: '2', suit: 'clubs' }],
          ['east', { rank: '9', suit: 'clubs' }],
        ],
        winner: 'east',
      },
      tricks_won: [1, 2],
    })
    expect(announcementOf(before, after, 'en')).toBe('Parisa won the trick for the opponents. Tricks: 2.')
  })

  it('reports the hand and the score, then the match result', () => {
    const hand = {
      hand_no: 1,
      tricks: [7, 5] as [number, number],
      points: [1, 0] as [number, number],
      kot: null,
      next_hakem: 'south' as const,
      next_dealer: 'south' as const,
      shelem: null,
    }
    const ended = view({ phase: 'hand_complete', last_hand: hand, scores: [1, 0] })
    expect(announcementOf(view(), ended, 'en')).toBe(
      'Hand over: 7 tricks to 5. Match 1 to 0.',
    )

    const over = view({ phase: 'match_complete', winner: 'a', scores: [7, 3] })
    expect(announcementOf(ended, over, 'en')).toBe('Match over: you won, 7 to 3.')
    expect(announcementOf(ended, view({ phase: 'match_complete', winner: 'b', scores: [3, 7] }), 'en')).toBe(
      'Match over: the opponents won, 7 to 3.',
    )
  })

  it('speaks the same event in Persian, with Persian names and digits', () => {
    const before = view({ trick: { led_by: 'south', led_suit: 'clubs', plays: [] } })
    const after = view({
      trick: null,
      last_trick: {
        plays: [
          ['north', { rank: 'A', suit: 'clubs' }],
          ['west', { rank: '5', suit: 'clubs' }],
          ['south', { rank: '2', suit: 'clubs' }],
          ['east', { rank: '9', suit: 'clubs' }],
        ],
        winner: 'east',
      },
      tricks_won: [1, 2],
    })
    const said = announcementOf(before, after, 'fa') ?? ''
    expect(said).toContain('دست را برای')
    expect(said).toContain('تیم مقابل')
    expect(said, 'Persian digits in a spoken count').toContain('۲')
  })

  it('prefers the bigger event when several happened in one view', () => {
    // Trump called and the turn became yours in the same view: the call is the news.
    const before = view({ trump: null, current: 'east' })
    const after = view({ trump: 'hearts', current: 'south' })
    expect(announcementOf(before, after, 'en')).toBe('Trump is Hearts.')

    // The hand ended on the trick just played: the summary is the news, not that trick.
    const hand = {
      hand_no: 1,
      tricks: [7, 5] as [number, number],
      points: [1, 0] as [number, number],
      kot: null,
      next_hakem: 'south' as const,
      next_dealer: 'south' as const,
      shelem: null,
    }
    const played = view({ trick: { led_by: 'south', led_suit: 'clubs', plays: [] } })
    const ended = view({ phase: 'hand_complete', last_hand: hand, trick: null })
    expect(announcementOf(played, ended, 'en')).toContain('Hand over')
  })

  it('stays silent when nothing worth saying changed', () => {
    expect(announcementOf(view(), view(), 'en')).toBeNull()
    expect(announcementOf(view({ hand_no: 2 }), view({ hand_no: 2 }), 'en')).toBeNull()
  })
})
