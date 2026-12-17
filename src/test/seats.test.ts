import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { SeatView } from '../components/Seat'

// The shell reaches i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { Frame } = await import('../components/Frame')
const { Seats } = await import('../components/Seats')
const { setLocale } = await import('../i18n')

const seat = (side: SeatView['side'], tricks: number): SeatView => ({
  side,
  name: side,
  tricks,
  active: side === 'south',
  mark: side === 'north',
  marker: '',
  own: side === 'south' || side === 'north',
})

const TWO = [seat('north', 2), seat('south', 3)]
const FOUR = [seat('north', 2), seat('west', 1), seat('east', 1), seat('south', 3)]

const shell = (seats: readonly SeatView[]): string =>
  renderToStaticMarkup(
    createElement(Frame, { title: 'Table', score: null }, createElement(Seats, { seats })),
  )

const seatCount = (markup: string): number => (markup.match(/class="seat"/g) ?? []).length

describe('player count is per game (AC-8)', () => {
  it('renders a 2-seat and a 4-seat fixture on one shell with no layout-break sentinel, in en and fa', () => {
    for (const locale of ['en', 'fa'] as const) {
      setLocale(locale)
      try {
        for (const [seats, expected] of [
          [TWO, 2],
          [FOUR, 4],
        ] as const) {
          const markup = shell(seats)
          expect(seatCount(markup), `${expected} seats in ${locale}`).toBe(expected)
          expect(markup, 'one shell').toContain('data-testid="table"')
          // No extra slot or sentinel is invented for the missing seats.
          expect(markup).not.toContain('data-layout-break')
          expect(markup).not.toContain('undefined')
          for (const view of seats) {
            expect(markup).toContain(`data-position="${view.side}"`)
          }
          // The locale really rendered: the trick count carries Persian digits in fa.
          expect(markup).toContain(locale === 'fa' ? '۳' : '3')
        }
      } finally {
        setLocale('en')
      }
    }
  })
})
