import { describe, expect, it, vi } from 'vitest'
import { ACE, INDEX, INNER_RULE } from '../cards/CardFace'
import { COURT_FIGURE } from '../cards/CourtArt'
import { COURT_META, type CourtRank } from '../cards/courtMeta'
import { PIP_LAYOUTS, PIP_SIZE, type Pip, type PipRank } from '../cards/pipLayouts'
import { SUIT_BOX, SUIT_PATHS } from '../cards/SuitGlyph'
import { RANKS, SUITS, type Card, type Rank, type Suit } from '../cards/types'

// The cards barrel is browser code: the i18n module reads storage and the document at import time.
// Node has neither, so the deck's public API is loaded after these two stubs.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { cards, cardName } = await import('../cards')

const PIP_RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10'] as const
const COURT_RANKS = ['J', 'Q', 'K'] as const
/** The whole layouts: 6 through 10 carry both the top and the bottom row. */
const FULL_RANKS = ['6', '7', '8', '9', '10'] as const

interface Box {
  x1: number
  y1: number
  x2: number
  y2: number
}

const intersects = (a: Box, b: Box): boolean =>
  a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1

// Both index cartouches, read from the geometry CardFace draws with: inset 16, 40 wide, 71 tall,
// the lower one the 180-degree mirror of the upper one.
const INDEX_RECTS: readonly Box[] = [
  {
    x1: INDEX.inset,
    y1: INDEX.inset,
    x2: INDEX.inset + INDEX.width,
    y2: INDEX.inset + INDEX.height,
  },
  {
    x1: 240 - INDEX.inset - INDEX.width,
    y1: 336 - INDEX.inset - INDEX.height,
    x2: 240 - INDEX.inset,
    y2: 336 - INDEX.inset,
  },
]

/** A pip's rectangle is its ink: the 46-unit drawing box holds a 10-wide diamond or a 20-wide heart. */
const glyphBox = (x: number, y: number, size: number, suit: Suit): Box => {
  const ink = SUIT_BOX[suit]
  const unit = size / 24
  return {
    x1: x + ink.x1 * unit,
    y1: y + ink.y1 * unit,
    x2: x + ink.x2 * unit,
    y2: y + ink.y2 * unit,
  }
}

const pipBox = (pip: Pip, suit: Suit): Box => {
  const x = pip.x - PIP_SIZE / 2
  const y = pip.y - PIP_SIZE / 2
  return glyphBox(x, y, PIP_SIZE, suit)
}

/** First row's top edge to last row's bottom edge. */
const pipBand = (rank: PipRank): number => {
  const ys = PIP_LAYOUTS[rank].map((pip) => pip.y)
  return Math.max(...ys) + PIP_SIZE / 2 - (Math.min(...ys) - PIP_SIZE / 2)
}

const grow = (box: Box, x: number, y: number): void => {
  box.x1 = Math.min(box.x1, x)
  box.y1 = Math.min(box.y1, y)
  box.x2 = Math.max(box.x2, x)
  box.y2 = Math.max(box.y2, y)
}

/** Bounding box of absolute M/L/H/V/Z path data; court paths use nothing else. */
const pathBox = (d: string): Box => {
  const box: Box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }
  let x = 0
  let y = 0
  for (const [, command = '', args = ''] of d.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const [first = 0, second = 0] = args.trim().split(/[\s,]+/).filter(Boolean).map(Number)
    if (command === 'M' || command === 'L') {
      x = first
      y = second
    } else if (command === 'H') {
      x = first
    } else if (command === 'V') {
      y = first
    } else {
      continue // Z closes onto the subpath start, which is already counted
    }
    grow(box, x, y)
  }
  return box
}

/** The figure's real extent, measured from the shapes CourtArt renders. */
const figureBox = (rank: CourtRank): Box => {
  const box: Box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }
  for (const shape of COURT_FIGURE[rank]) {
    if ('d' in shape) {
      const part = pathBox(shape.d)
      grow(box, part.x1, part.y1)
      grow(box, part.x2, part.y2)
    } else {
      grow(box, shape.cx - shape.r, shape.cy - shape.r)
      grow(box, shape.cx + shape.r, shape.cy + shape.r)
    }
  }
  return box
}

const isPipRank = (rank: Rank): boolean => (PIP_RANKS as readonly Rank[]).includes(rank)

describe('deck', () => {
  it('is the 52 unique rank x suit combinations', () => {
    const key = (card: Card) => `${card.rank}-${card.suit}`
    const deck = cards()
    const expected = RANKS.flatMap((rank) => SUITS.map((suit) => `${rank}-${suit}`))

    expect(deck).toHaveLength(52)
    expect(deck.map(key).sort()).toEqual(expected.sort())
  })
})

describe('pip layouts (AC-32)', () => {
  it('covers the pip ranks exactly; A and the court cards carry no pips', () => {
    for (const rank of RANKS) {
      const hasLayout = rank in PIP_LAYOUTS
      if (!hasLayout) expect(rank === 'A' || (COURT_RANKS as readonly Rank[]).includes(rank), rank).toBe(true)
    }
    expect(Object.keys(PIP_LAYOUTS).sort()).toEqual([...PIP_RANKS].sort())
  })

  it('has as many pips as the rank says, 2 through 10', () => {
    for (const rank of PIP_RANKS) {
      expect(PIP_LAYOUTS[rank], rank).toHaveLength(Number(rank))
    }
  })

  it('never places two pips on the same centre', () => {
    for (const rank of PIP_RANKS) {
      const keys = PIP_LAYOUTS[rank].map((pip) => `${pip.x},${pip.y}`)
      expect(new Set(keys).size, rank).toBe(keys.length)
    }
  })

  // The brief's fidelity bar, measured not felt: 46-unit pips, a band >= 55% of the card height,
  // and no pip rectangle inside either index cartouche.
  it('draws every pip 46 units tall', () => {
    expect(PIP_SIZE).toBe(46)
  })

  it('spans at least 185 of the 336 units for every full layout', () => {
    for (const rank of FULL_RANKS) {
      expect(pipBand(rank), `${rank} pip band`).toBeGreaterThanOrEqual(185)
    }
  })

  it('never places a pip rectangle inside either index cartouche', () => {
    for (const rank of PIP_RANKS) {
      for (const suit of SUITS) {
        for (const pip of PIP_LAYOUTS[rank]) {
          const box = pipBox(pip, suit)
          for (const index of INDEX_RECTS) {
            expect(intersects(box, index), `${rank}${suit} at ${pip.x},${pip.y}`).toBe(false)
          }
          expect(box.x1, `${rank}${suit} inside the card`).toBeGreaterThan(0)
          expect(box.x2, `${rank}${suit} inside the card`).toBeLessThan(240)
          expect(box.y1, `${rank}${suit} inside the card`).toBeGreaterThan(0)
          expect(box.y2, `${rank}${suit} inside the card`).toBeLessThan(336)
        }
      }
    }
  })
})

describe('court art', () => {
  it('gives K, Q and J a different headgear, shoulder line and accessory', () => {
    const metas = COURT_RANKS.map((rank) => COURT_META[rank])
    expect(new Set(metas.map((meta) => meta.headgear)).size).toBe(3)
    expect(new Set(metas.map((meta) => meta.shoulders)).size).toBe(3)
    expect(new Set(metas.map((meta) => meta.accessory)).size).toBe(3)
  })

  // Measured from the shapes CourtArt draws, not from a declared size: a figure that shrinks back
  // to a head on a bottle fails here.
  it('fills at least 60% of the card height and 132 units wide for every rank', () => {
    for (const rank of COURT_RANKS) {
      const box = figureBox(rank)
      expect(box.y2 - box.y1, `${rank} figure height`).toBeGreaterThanOrEqual(202)
      expect(box.x2 - box.x1, `${rank} figure width`).toBeGreaterThanOrEqual(132)
      // optically centred: the figure's midline stays within 8 units of the card's
      expect(Math.abs((box.y1 + box.y2) / 2 - 168), `${rank} figure centre`).toBeLessThanOrEqual(8)
    }
  })

  it('draws court paths with the commands the bbox reader understands', () => {
    for (const rank of COURT_RANKS) {
      for (const shape of COURT_FIGURE[rank]) {
        if ('d' in shape) expect(shape.d, `${rank} path`).toMatch(/^[MLHVZ0-9 .,-]+$/)
      }
    }
  })
})

describe('inner rule (design brief, Card anatomy)', () => {
  /** The rule belongs to the card, so every mark a face draws must stay strictly inside it. */
  const ruleBox: Box = {
    x1: INNER_RULE.inset,
    y1: INNER_RULE.inset,
    x2: 240 - INNER_RULE.inset,
    y2: 336 - INNER_RULE.inset,
  }
  const inside = (box: Box): boolean =>
    box.x1 > ruleBox.x1 && box.y1 > ruleBox.y1 && box.x2 < ruleBox.x2 && box.y2 < ruleBox.y2

  it('is a plain rounded rect inset 12 with rx 4', () => {
    expect(INNER_RULE).toEqual({ inset: 12, rx: 4 })
  })

  it('has every pip, the ace pip, both indexes and every court figure inside it', () => {
    for (const rank of PIP_RANKS) {
      for (const suit of SUITS) {
        for (const pip of PIP_LAYOUTS[rank]) {
          expect(inside(pipBox(pip, suit)), `${rank}${suit} at ${pip.x},${pip.y}`).toBe(true)
        }
      }
    }

    for (const suit of SUITS) {
      expect(inside(glyphBox(ACE.x, ACE.y, ACE.size, suit)), `A${suit}`).toBe(true)
    }

    for (const index of INDEX_RECTS) expect(inside(index), 'index cartouche').toBe(true)

    for (const rank of COURT_RANKS) expect(inside(figureBox(rank)), `${rank} figure`).toBe(true)
  })
})

describe('suit glyphs (AC-49)', () => {
  it('has exactly one path per suit, drawn with straight and arc commands only', () => {
    expect(Object.keys(SUIT_PATHS).sort()).toEqual([...SUITS].sort())
    expect(new Set(Object.values(SUIT_PATHS)).size).toBe(4)
    for (const path of Object.values(SUIT_PATHS)) {
      expect(path.startsWith('M')).toBe(true)
      // no curves (C/S/Q/T): the brief allows straight lines and arcs only
      expect(path, path).toMatch(/^[MLAHVZ0-9 .,-]+$/)
    }
  })
})

describe('card names (AC-8, AC-12, AC-47)', () => {
  it('names cards in words for courts and keeps Latin digits in both locales', () => {
    expect(cardName({ rank: 'Q', suit: 'hearts' }, 'en')).toBe('Queen of Hearts')
    expect(cardName({ rank: 'Q', suit: 'hearts' }, 'fa')).toBe('بی‌بی دل')
    expect(cardName({ rank: 'A', suit: 'spades' }, 'fa')).toBe('آس پیک')
    expect(cardName({ rank: '10', suit: 'diamonds' }, 'en')).toBe('10 of Diamonds')
    expect(cardName({ rank: '10', suit: 'diamonds' }, 'fa')).toBe('10 خشت')
  })

  it('is unique for all 52 cards in both locales', () => {
    for (const locale of ['en', 'fa'] as const) {
      const names = cards().map((card) => cardName(card, locale))
      expect(new Set(names).size, locale).toBe(52)
    }
  })
})

describe('court ranks', () => {
  it('are exactly the ranks without pips or an ace pip', () => {
    expect(RANKS.filter((rank) => !isPipRank(rank) && rank !== 'A')).toEqual([...COURT_RANKS])
  })
})
