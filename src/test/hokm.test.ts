import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { HokmHandSummary, HokmState } from '../games/registry'
import type { View } from '../ipc/types'
import { SAMPLE_RESPONSE } from './sample'

// The board reaches i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { HandSummary: HandSummaryView } = await import('../games/hokm/HandSummary')
const { MatchEnd } = await import('../games/hokm/MatchEnd')

const hand = (kot: HokmHandSummary['kot'] = null): HokmHandSummary => ({
  hand_no: 1,
  tricks: [7, 5],
  points: [1, 0],
  kot,
  next_hakem: 'south',
  next_dealer: 'south',
})

const base = SAMPLE_RESPONSE.view.state as HokmState & { game: 'hokm' }
const view = (over: Partial<HokmState> = {}): View => ({
  ...SAMPLE_RESPONSE.view,
  state: { ...base, ...over },
})

describe('the Hokm hand summary (AC-7)', () => {
  it('shows the two team totals and names a kot', () => {
    const markup = renderToStaticMarkup(createElement(HandSummaryView, { hand: hand('kot'), myTeam: 'a' }))
    expect(markup).toContain('data-testid="hand-summary-rows"')
    expect(markup).toContain('Tricks')
    expect(markup).toContain('Points')
    expect(markup).toContain('7\u2009\u2013\u20095')
    expect(markup).toContain('1\u2009\u2013\u20090')
    expect(markup).toContain('Kot')

    const koti = renderToStaticMarkup(createElement(HandSummaryView, { hand: hand('hakem_koti'), myTeam: 'a' }))
    expect(koti).toContain('Hakem-koti')
  })
})

describe('the Hokm end screen (AC-22)', () => {
  it('names the winning team, the final score and the hand it was won on', () => {
    const markup = renderToStaticMarkup(
      createElement(MatchEnd, {
        view: view({ phase: 'match_complete', winner: 'a', scores: [7, 3], last_hand: hand() }),
        onReplay: () => {},
        onMenu: () => {},
      }),
    )
    expect(markup).toContain('data-testid="match-end"')
    expect(markup).toContain('You won the match')
    expect(markup).toContain('data-testid="scoreboard"')
    expect(markup).toContain('7\u2009\u2013\u20093')
    expect(markup).toContain('data-testid="hand-summary-rows"')
    expect(markup).toContain('data-testid="play-again"')
  })

  it('names the opponents when they won', () => {
    const markup = renderToStaticMarkup(
      createElement(MatchEnd, {
        view: view({ phase: 'match_complete', winner: 'b', scores: [3, 7] }),
        onReplay: () => {},
        onMenu: () => {},
      }),
    )
    expect(markup).toContain('The opponents won')
    expect(markup).toContain('data-won="false"')
  })
})
