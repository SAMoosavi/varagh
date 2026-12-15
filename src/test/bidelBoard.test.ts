import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { HandSummary, MatchView, Seat } from '../ipc/types'

// The board reaches i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { HandSummaryPanel } = await import('../components/HandSummaryPanel')
const { MatchEnd } = await import('../screens/MatchEnd')
const { seatsOf } = await import('../screens/Match')
const { setLocale } = await import('../i18n')

const view = (over: Partial<MatchView> = {}): MatchView => ({
  seq: 9,
  phase: 'playing',
  game: 'bidel',
  you: 'south',
  difficulty: 'normal',
  target: 100,
  scores: [0, 0],
  hand_no: 1,
  hakem: null,
  dealer: 'south',
  trump: null,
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
  bidel_winner: null,
  penalties: [0, 0, 0, 0],
  hearts_broken: false,
  first_trick: true,
  ...over,
})

const bidelHand = (penalty: [number, number, number, number], moon: Seat | null): HandSummary => ({
  hand_no: 1,
  tricks: [0, 0],
  points: [0, 0],
  kot: null,
  next_hakem: null,
  next_dealer: 'east',
  shelem: null,
  bidel: { penalty, moon },
})

const summaryOf = (hand: HandSummary): string =>
  renderToStaticMarkup(createElement(HandSummaryPanel, { hand, myTeam: 'a' }))

const endOf = (next: MatchView): string =>
  renderToStaticMarkup(
    createElement(MatchEnd, {
      view: next,
      onReplay: () => undefined,
      onMenu: () => undefined,
    }),
  )

describe('Bidel board (AC-12, AC-13)', () => {
  it('gives each of the four seats its own penalty total, never a team trick count', () => {
    const seats = seatsOf(view({ penalties: [50, 40, 30, 20] }), 'en')
    expect([seats.south.tricks, seats.east.tricks, seats.north.tricks, seats.west.tricks]).toEqual([
      50, 40, 30, 20,
    ])
    // The unit is spoken: 0 is the best seat here, so a bare number would read as a score.
    expect(seats.west.marker).toBe('Penalty points 20')
  })

  it('still shows the trick count in the team games', () => {
    const seats = seatsOf(view({ game: 'hokm', tricks_won: [7, 2] }), 'en')
    expect(seats.north.tricks, 'north is on your team').toBe(7)
    expect(seats.east.tricks, 'east is an opponent').toBe(2)
    expect(seats.east.marker).toBe('')
  })

  it('shows the hand as four seat penalties and names the moon in words', () => {
    const plain = summaryOf(bidelHand([12, 8, 6, 0], null))
    for (const name of ['You', 'Partner', 'Parisa', 'Arash']) expect(plain).toContain(name)
    expect(plain).toContain('12')
    expect(plain, 'no team pair').not.toContain('Tricks')

    const moon = summaryOf(bidelHand([0, 26, 26, 26], 'south'))
    expect(moon).toContain('You took every penalty card — the others take 26.')
  })

  it('takes Persian digits from formatNumber, not from the dictionary', () => {
    setLocale('fa')
    try {
      const moon = summaryOf(bidelHand([0, 26, 26, 26], 'east'))
      expect(moon).toContain('۲۶')
    } finally {
      setLocale('en')
    }
  })
})

describe('Bidel end screen (AC-13)', () => {
  it('names the seat with the fewest penalties and shows all four totals', () => {
    const markup = endOf(view({ phase: 'match_complete', penalties: [90, 70, 110, 66], bidel_winner: 'west' }))
    expect(markup).toContain('Arash won the match')
    expect(markup).toContain('data-testid="bidel-totals"')
    for (const total of ['90', '70', '110', '66']) expect(markup).toContain(total)
    expect(markup, 'no team score on a Bidel board').not.toContain('scoreboard')
  })

  it('calls a match with no winner a draw', () => {
    const markup = endOf(view({ phase: 'match_complete', penalties: [100, 110, 90, 120], bidel_winner: null }))
    expect(markup).toContain('The match is drawn')
    expect(markup).toContain('data-won="false"')
  })

  it('leaves the team games exactly as they were', () => {
    const hokm = view({ game: 'hokm', phase: 'match_complete', winner: 'a', scores: [7, 3] })
    const markup = endOf(hokm)
    expect(markup).toContain('You won the match')
    expect(markup).toContain('scoreboard')
    expect(markup).not.toContain('bidel-totals')
  })
})
