import { CourtArt } from './CourtArt'
import { PIP_LAYOUTS, PIP_SIZE, type PipRank } from './pipLayouts'
import { SuitGlyph } from './SuitGlyph'
import type { Card, Rank, Suit } from './types'

// Index block (design brief, Card anatomy): rank cap-height 44, 3-unit gap, 24-unit suit glyph,
// inset 16. Vazirmatn's cap height is ~0.71 em, hence 62 for 44 units. Exported so the pip
// clearance test reads the same numbers this component draws.
const RANK_CAP = 44
const INDEX_GAP = 3
const INDEX_SUIT = 24
/** The public API labels cards by bbox, so the widest rank ("10") is condensed to keep the block narrow. */
const RANK_WIDTH = 40

export const INDEX = {
  inset: 16,
  rankCap: RANK_CAP,
  gap: INDEX_GAP,
  suit: INDEX_SUIT,
  width: RANK_WIDTH,
  /** rank cap + gap + suit glyph: the cartouche a pip or a court figure may not touch. */
  height: RANK_CAP + INDEX_GAP + INDEX_SUIT,
} as const

const RANK_FONT_SIZE = 62
const INDEX_BASELINE = INDEX.inset + INDEX.rankCap
const INDEX_SUIT_TOP = INDEX_BASELINE + INDEX.gap

/** The ace's one pip: 120 units, centred on the face inside the card's inner rule. */
export const ACE = { x: 60, y: 108, size: 120 } as const
/**
 * The one rule that belongs to the card (design brief, Card anatomy): a plain rounded rect inset
 * 12, 1 unit, so every face gets the same border. Art sits inside it, never over it; the courts
 * therefore need no frame of their own. No face carries a second frame: the ace's pip frame at
 * inset 34 read as a third concentric rectangle, so an ace is the rule plus its one 120-unit pip.
 */
export const INNER_RULE = { inset: 12, rx: 4 } as const

function Index({ rank, suit }: Card) {
  return (
    <>
      <text
        className="card-face__rank"
        x={INDEX.inset}
        y={INDEX_BASELINE}
        fontSize={RANK_FONT_SIZE}
        textLength={rank === '10' ? RANK_WIDTH : undefined}
        lengthAdjust={rank === '10' ? 'spacingAndGlyphs' : undefined}
      >
        {rank}
      </text>
      <g transform={`translate(${INDEX.inset} ${INDEX_SUIT_TOP})`}>
        <SuitGlyph suit={suit} size={INDEX.suit} />
      </g>
    </>
  )
}

function Pips({ rank, suit }: { rank: PipRank; suit: Suit }) {
  return (
    <g>
      {PIP_LAYOUTS[rank].map((pip) => (
        <g
          key={`${pip.x}-${pip.y}`}
          transform={`translate(${pip.x - PIP_SIZE / 2} ${pip.y - PIP_SIZE / 2})`}
        >
          <SuitGlyph suit={suit} size={PIP_SIZE} />
        </g>
      ))}
    </g>
  )
}

function Ace({ suit }: { suit: Suit }) {
  return (
    <g transform={`translate(${ACE.x} ${ACE.y})`}>
      <SuitGlyph suit={suit} size={ACE.size} />
    </g>
  )
}

const isCourt = (rank: Rank) => rank === 'J' || rank === 'Q' || rank === 'K'

function body(rank: Rank, suit: Suit) {
  if (rank === 'A') return <Ace suit={suit} />
  if (isCourt(rank)) return <CourtArt rank={rank} suit={suit} />
  return <Pips rank={rank} suit={suit} />
}

/**
 * A card face is one 240x336 drawing: the container sizes it and `viewBox` keeps it crisp at any
 * width (AC-32/33). `direction: ltr` lives in CSS so a face never mirrors in RTL (AC-8).
 */
export function CardFace({ card }: { card: Card }) {
  return (
    <svg className="card-face" viewBox="0 0 240 336" data-suit={card.suit} aria-hidden="true" focusable="false">
      <rect
        className="card-face__inner"
        x={INNER_RULE.inset}
        y={INNER_RULE.inset}
        width={240 - INNER_RULE.inset * 2}
        height={336 - INNER_RULE.inset * 2}
        rx={INNER_RULE.rx}
      />
      {body(card.rank, card.suit)}
      <Index {...card} />
      {/* classic 180-degree mirrored index */}
      <g transform="rotate(180 120 168)">
        <Index {...card} />
      </g>
    </svg>
  )
}
