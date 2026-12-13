import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { cardAttrs } from '../cards/cardAttrs'
import { cardKey, type Card } from '../cards/types'

// The card components reach i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { CardButton } = await import('../cards/CardButton')

const ACE: Card = { rank: 'A', suit: 'spades' }
const render = (props: { legal?: boolean; dim?: boolean }): string =>
  renderToStaticMarkup(createElement(CardButton, { card: ACE, ...props }))

describe('card button', () => {
  // The regression this pins: `legal` is empty for every seat that is not on turn, so the trump
  // screen showed the hākem's five cards at 40 % opacity the player had to pick a trump from.
  it('keeps a trump-call card at full opacity', () => {
    expect(render({ legal: false, dim: false })).toContain('data-dim="false"')
  })

  it('dims an illegal card in a live trick, by default from `legal` alone', () => {
    expect(render({ legal: false })).toContain('data-dim="true"')
    expect(render({ legal: true })).toContain('data-dim="false"')
  })

  it('never announces a non-playable card as a button action', () => {
    expect(render({ legal: false })).toContain('aria-disabled="true"')
    expect(render({ legal: true })).toContain('aria-disabled="false"')
  })

  it('fires onPlay only for a legal card', () => {
    const onPlay = vi.fn()
    cardAttrs(ACE, false, false, onPlay).onClick?.()
    expect(onPlay).not.toHaveBeenCalled()
    cardAttrs(ACE, true, false, onPlay).onClick?.()
    expect(onPlay).toHaveBeenCalledWith(ACE)
  })

  it('takes identity from the card, not the order it arrived in', () => {
    expect(new Set([ACE, { ...ACE }].map(cardKey)).size).toBe(1)
  })
})
