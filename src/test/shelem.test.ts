import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { HandSummary, ShelemHand } from '../ipc/types'

// The panel reaches i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { HandSummaryPanel } = await import('../games/legacy/HandSummaryPanel')

/**
 * The summary exactly as the engine serializes it (`ShelemHand` in the contract), so this test is
 * about the screen's arithmetic, not about inventing a shape: card points plus 5 per trick are the
 * two halves a player can check, and the hand score is what the scoreboard gains (AC-25).
 */
const contract: ShelemHand = {
  declarer: 'south',
  bid: 100,
  card_points: [65, 35],
  trick_points: [40, 25],
  made: true,
  slam: false,
}

const made: HandSummary = {
  hand_no: 3,
  tricks: [8, 5],
  points: [105, 60],
  kot: null,
  next_hakem: null,
  next_dealer: 'east',
  shelem: contract,
  bidel: null,
}

const failed: HandSummary = {
  ...made,
  tricks: [6, 7],
  points: [0, 85],
  shelem: { ...contract, bid: 150, card_points: [50, 50], trick_points: [30, 35], made: false },
}

const render = (hand: HandSummary): { markup: string; rows: number[][] } => {
  const markup = renderToStaticMarkup(createElement(HandSummaryPanel, { hand, myTeam: 'a' }))
  const rows = [...markup.matchAll(/<dd[^>]*>([^<]*)<\/dd>/g)].map((match) =>
    (match[1] ?? '')
      .split('\u2009\u2013\u2009')
      .map((value) => Number(value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))))),
  )
  return { markup, rows }
}

describe('the Shelem hand summary (AC-25)', () => {
  it('shows tricks, card points, trick points and the hand score for both teams', () => {
    const { markup, rows } = render(made)
    expect(markup).toContain('Card points')
    expect(markup).toContain('Trick points')
    expect(markup).toContain('Hand score')
    expect(rows).toEqual([
      [8, 5],
      [65, 35],
      [40, 25],
      [105, 60],
    ])
  })

  it('adds up on screen: card points plus 5 a trick are the hand score the scoreboard gained', () => {
    for (const hand of [made, failed]) {
      const { rows } = render(hand)
      const shelem = hand.shelem!
      const [tricks, cards, trickPoints, score] = rows as [number[], number[], number[], number[]]
      // The two halves are checkable by a player: five a trick, and 100 card points in the deck.
      expect(trickPoints).toEqual(tricks.map((count) => count * 5))
      expect(cards[0]! + cards[1]!).toBe(100)
      // A hand is 165 points, the scoreboard gains the award, and a failed bid scores nothing.
      const raws = [cards[0]! + trickPoints[0]!, cards[1]! + trickPoints[1]!]
      expect(raws[0]! + raws[1]!).toBe(shelem.slam ? 330 : 165)
      expect(score).toEqual(hand.points)
      const mine = shelem.declarer === 'south' ? 0 : 1
      expect(score[1 - mine], 'the opponents keep their raw').toBe(raws[1 - mine])
      expect(score[mine], shelem.made ? 'a made contract scores what it made' : 'a failed one scores nothing').toBe(
        shelem.made ? raws[mine] : 0,
      )
    }
  })

  it('names the contract and never hides its result behind a colour', () => {
    expect(render(made).markup).toContain('Bid <span dir="ltr">100</span>')
    expect(render(made).markup).toContain('Made')
    expect(render(failed).markup).toContain('Failed')
    expect(render(failed).markup).toContain('Bid <span dir="ltr">150</span>')
  })

  it('names a slam instead of leaving 330 unexplained', () => {
    const slam: HandSummary = {
      ...made,
      tricks: [13, 0],
      points: [330, 0],
      shelem: { ...contract, slam: true, trick_points: [65, 0], card_points: [100, 0] },
    }
    const { markup, rows } = render(slam)
    expect(markup).toContain('Slam')
    expect(rows.at(-1)).toEqual([330, 0])
  })
})
