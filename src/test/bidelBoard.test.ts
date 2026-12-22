import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Card } from '../cards'
import type { Seat } from '../game/ring'
import type {
  AnyState,
  AuctionView,
  BidelHandSummary,
  BidelState,
  HokmState,
} from '../games/registry'
import type { View } from '../ipc/types'

// The board reaches i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { HandSummaryPanel } = await import('../games/bidel/Summary')
const { PassingPanel } = await import('../games/bidel/PassingPanel')
const { MatchEnd } = await import('../games/bidel/End')
const { seatsOf, bidelSurfaces, BidelPill, BidelBan } = await import('../games/bidel/BidelBoard')
const { announcementOf } = await import('../games/bidel/announce')
const { seatsOf: hokmSeatsOf } = await import('../games/hokm/Board')
const { MatchEnd: HokmMatchEnd } = await import('../games/hokm/MatchEnd')
const { setLocale } = await import('../i18n')

const envelope = (state: AnyState): View => ({
  seq: 9,
  turn: 'human',
  difficulty: 'normal',
  state,
})

const bidelState = (over: Partial<BidelState> = {}): BidelState & { game: 'bidel' } => ({
  game: 'bidel',
  phase: 'playing',
  target: 100,
  hand_no: 1,
  dealer: 'south',
  current: 'south',
  trick: null,
  last_trick: null,
  your_hand: [],
  legal: [],
  hand_counts: [13, 13, 13, 13],
  last_hand: null,
  penalties: [0, 0, 0, 0],
  bidel_winner: null,
  hearts_broken: false,
  first_trick: true,
  pass_direction: null,
  ...over,
})

const view = (over: Partial<BidelState> = {}): View => envelope(bidelState(over))

const hokmState = (over: Partial<HokmState> = {}): HokmState & { game: 'hokm' } => ({
  game: 'hokm',
  phase: 'playing',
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
  winner: null,
  ...over,
})
const hokmView = (over: Partial<HokmState> = {}): View => envelope(hokmState(over))

const AUCTION: AuctionView = {
  high: null,
  bids: [null, null, null, null],
  passed: [false, false, false, false],
  legal_bids: [100, 105, 110, 115, 120, 125, 130, 135, 140, 145, 150, 155, 160, 165],
  may_pass: true,
  declarer: null,
}

const shelemView = (): View =>
  envelope({
    game: 'shelem',
    phase: 'auction',
    target: 1200,
    scores: [0, 0],
    hand_no: 1,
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
    auction: AUCTION,
    winner: null,
  })

const bidelHand = (penalty: [number, number, number, number], moon: Seat | null): BidelHandSummary => ({
  hand_no: 1,
  next_dealer: 'east',
  bidel: { penalty, moon },
})

const summaryOf = (hand: BidelHandSummary): string =>
  renderToStaticMarkup(createElement(HandSummaryPanel, { hand }))

const endOf = (next: View, component = MatchEnd): string =>
  renderToStaticMarkup(
    createElement(component, {
      view: next,
      onReplay: () => undefined,
      onMenu: () => undefined,
    }),
  )

const CARDS: Card[] = [
  { rank: 'A', suit: 'spades' },
  { rank: 'K', suit: 'hearts' },
  { rank: 'Q', suit: 'diamonds' },
]

const passingOf = (
  chosen: readonly Card[],
  over: { direction?: 'right' | 'left' | 'across'; waiting?: boolean } = {},
): string =>
  renderToStaticMarkup(
    createElement(PassingPanel, {
      chosen,
      direction: 'right',
      waiting: false,
      onUndo: () => undefined,
      onConfirm: () => undefined,
      ...over,
    }),
  )

/** The opening tag of a test id, so a `disabled` attribute is checked on that control only. */
const tagOf = (html: string, testid: string): string => {
  const start = html.indexOf(`data-testid="${testid}"`)
  return html.slice(start, html.indexOf('>', start))
}

describe('Bidel board (AC-12, AC-13)', () => {
  it('gives each of the four seats its own score, never a team trick count', () => {
    const seats = seatsOf(bidelState({ penalties: [-50, -40, -30, -20] }), 'en')
    expect([seats.south.tricks, seats.east.tricks, seats.north.tricks, seats.west.tricks]).toEqual([
      -50, -40, -30, -20,
    ])
    // The unit is spoken: a score counts down from 0, so a bare number would read as a score.
    expect(seats.west.marker).toBe('Score \u2066−20\u2069')
  })

  it('still shows the trick count in the team games', () => {
    const seats = hokmSeatsOf(hokmState({ tricks_won: [7, 2] }))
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
  it('names the seat closest to 0 and shows all four scores', () => {
    const markup = endOf(view({ phase: 'match_complete', penalties: [-90, -70, -110, -66], bidel_winner: 'west' }))
    expect(markup).toContain('Arash won the match')
    expect(markup).toContain('data-testid="bidel-totals"')
    for (const total of ['−90', '−70', '−110', '−66']) expect(markup).toContain(total)
    expect(markup, 'no team score on a Bidel board').not.toContain('scoreboard')
  })

  it('renders the fa score as U+2212 then Persian digits, never an ASCII hyphen', () => {
    setLocale('fa')
    try {
      const markup = endOf(
        view({ phase: 'match_complete', penalties: [-90, -70, -110, -66], bidel_winner: 'west' }),
      )
      expect(markup).toContain('\u2212۹۰')
      expect(markup).not.toContain('-۹۰')
      expect(markup, 'no ASCII hyphen anywhere in the score').not.toMatch(/>\s*-[۰-۹]/)
    } finally {
      setLocale('en')
    }
  })

  it('calls a match with no winner a draw', () => {
    const markup = endOf(view({ phase: 'match_complete', penalties: [-100, -110, -90, -120], bidel_winner: null }))
    expect(markup).toContain('The match is drawn')
    expect(markup).toContain('data-won="false"')
  })

  it('leaves the team games exactly as they were', () => {
    const markup = endOf(
      hokmView({ phase: 'match_complete', winner: 'a', scores: [7, 3] }),
      HokmMatchEnd,
    )
    expect(markup).toContain('You won the match')
    expect(markup).toContain('scoreboard')
    expect(markup).not.toContain('bidel-totals')
  })
})

describe('Bidel passing panel (AC-3, AC-4)', () => {
  it('renders the direction the view carries, only in the exchange', () => {
    const pass = (over: Partial<BidelState>) => bidelSurfaces(view(over)).pass
    expect(pass({ phase: 'passing', hand_no: 1, pass_direction: 'right' })).toBe('right')
    expect(pass({ phase: 'passing', hand_no: 2, pass_direction: 'left' })).toBe('left')
    expect(pass({ phase: 'passing', hand_no: 3, pass_direction: 'across' })).toBe('across')
    expect(
      pass({ phase: 'passing', hand_no: 5, pass_direction: 'right' }),
      'the cycle comes from the engine, not the board',
    ).toBe('right')
    expect(
      pass({ phase: 'playing', hand_no: 4, pass_direction: null }),
      'hand 4 passes nothing and opens in playing',
    ).toBeNull()
    expect(
      pass({ phase: 'playing', hand_no: 1, pass_direction: 'right' }),
      'no panel once the exchange is over',
    ).toBeNull()
    expect(bidelSurfaces(hokmView({ phase: 'trump_call' })).pass).toBeNull()
  })

  it('says the direction of this hand in words', () => {
    expect(passingOf([], { direction: 'right' })).toContain('Pass to the right this hand.')
    expect(passingOf([], { direction: 'left' })).toContain('Pass to the left this hand.')
    expect(passingOf([], { direction: 'across' })).toContain('Pass across this hand.')
  })

  it('counts to exactly three and enables Confirm only at three', () => {
    for (const count of [0, 1, 2]) {
      const html = passingOf(CARDS.slice(0, count))
      expect(html, `${count} chosen`).toContain(`${count} of 3 selected`)
      expect(tagOf(html, 'passing-confirm'), `disabled at ${count}`).toContain('disabled')
    }
    const three = passingOf(CARDS)
    expect(three).toContain('3 of 3 selected')
    expect(tagOf(three, 'passing-confirm')).not.toContain('disabled')
  })

  it('says it is waiting and sends nothing more after Confirm', () => {
    const html = passingOf(CARDS, { waiting: true })
    expect(html).toContain('Cards passed. Waiting for the other three players.')
    expect(html, 'not a second Confirm').toContain('data-waiting="true"')
    expect(tagOf(html, 'passing-confirm')).toContain('disabled')
    expect(tagOf(html, 'passing-undo')).toContain('disabled')
  })

  it('takes Persian digits and words from the dictionary', () => {
    setLocale('fa')
    try {
      const html = passingOf(CARDS.slice(0, 2))
      expect(html).toContain('۲ از ۳')
      expect(html).toContain('این دست به سمت راست پاس بدهید.')
    } finally {
      setLocale('en')
    }
  })
})

describe('Bidel states in words (AC-7, AC-8, AC-12)', () => {
  it('shows the hearts-broken pill only once hearts are broken', () => {
    expect(renderToStaticMarkup(createElement(BidelPill))).toContain('Hearts broken')
    expect(bidelSurfaces(view({ hearts_broken: false })).heartsBroken).toBe(false)
    expect(bidelSurfaces(view({ hearts_broken: true })).heartsBroken).toBe(true)
    expect(bidelSurfaces(view({ hearts_broken: true, phase: 'hand_complete' })).heartsBroken).toBe(false)
    expect(bidelSurfaces(hokmView({ phase: 'playing' })).heartsBroken).toBe(false)
  })

  it('states the first-trick ban on trick 1 only', () => {
    expect(renderToStaticMarkup(createElement(BidelBan))).toContain(
      'no hearts and no Queen of Spades',
    )
    expect(bidelSurfaces(view({ first_trick: true })).ban).toBe(true)
    expect(bidelSurfaces(view({ first_trick: false })).ban).toBe(false)
    expect(bidelSurfaces(view({ first_trick: true, phase: 'hand_complete' })).ban).toBe(false)
    expect(bidelSurfaces(hokmView({ phase: 'playing' })).ban).toBe(false)
  })

  it('labels the four seat totals as penalty points, and only in Bidel', () => {
    expect(bidelSurfaces(view()).penaltyLabel).toBe(true)
    expect(bidelSurfaces(hokmView()).penaltyLabel).toBe(false)
    expect(bidelSurfaces(shelemView()).penaltyLabel).toBe(false)
  })

  it('announces a Bidel trick by its seat and card, not a team and a zero count', () => {
    const before = view({ trick: { led_by: 'south', led_suit: 'clubs', plays: [] } })
    const after = view({
      trick: null,
      last_trick: {
        plays: [
          ['south', { rank: 'A', suit: 'clubs' }],
          ['east', { rank: '9', suit: 'clubs' }],
        ],
        winner: 'south',
      },
      first_trick: false,
    })
    expect(announcementOf(before, after, 'en')).toBe('You won the trick with Ace of Clubs.')
    expect(announcementOf(before, after, 'fa')).toBe('شما دست را با آس گشنیز برد.')
  })
})
