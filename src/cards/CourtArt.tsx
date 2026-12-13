import {
  COURT_META,
  type CourtAccessory,
  type CourtHeadgear,
  type CourtRank,
  type CourtShoulders,
} from './courtMeta'
import { SuitGlyph } from './SuitGlyph'
import type { Suit } from './types'

/**
 * Court art is data, not markup: every shape is a path or a circle on the 240x336 card grid, so the
 * figure's real bounding box can be measured in the test instead of asserted from a declared
 * number. Paths use absolute M/L/H/V/Z only, which is all the bbox reader understands.
 */
export type CourtShape = { d: string; line?: true } | { cx: number; cy: number; r: number }

// Two weights only: a 3-unit ink outline over one warm half-tone fill (`court__ink`), plus
// detail lines in ink with no fill (`court__line`). The suit emblem is the only suit colour.
//
// Composition (design brief, Card anatomy): the head sits directly on the garment, shoulders are
// 136 units wide where a bottle's were 60, and the figure runs from ~60 to 274 so it fills the
// 34-inset frame (>= 202 units, optically centred on y = 168).
const HEAD: CourtShape = { cx: 120, cy: 122, r: 24 }
/** High collar: its top corners hide behind the head, so no neck gap can open under any rank. */
const COLLAR: CourtShape = { d: 'M104 152 V136 H136 V152 Z' }

const GARMENT: Record<CourtShoulders, CourtShape> = {
  square: { d: 'M52 274 V178 L70 142 H170 L188 178 L181 249 V274 Z' },
  sloped: { d: 'M120 142 L188 172 L181 249 V274 H60 L52 172 Z' },
  turned: { d: 'M54 274 L60 176 L84 144 L134 150 L190 192 L181 249 V274 Z' },
}

/** A lapel V wide enough to read at 96 px: the two legs are 48 units apart at the collar. */
const LAPEL: Record<CourtShoulders, CourtShape> = {
  square: { d: 'M96 146 L120 216 L144 146', line: true },
  sloped: { d: 'M108 158 L120 210 L132 158', line: true },
  turned: { d: 'M104 158 L122 220 L138 164', line: true },
}

const HEADGEAR: Record<CourtHeadgear, readonly CourtShape[]> = {
  // closed crown: solid band plus three filled points up to y = 60
  crown: [
    { d: 'M96 106 H144 V94 H96 Z' },
    { d: 'M96 98 L100 66 L110 90 L120 60 L130 90 L140 66 L144 98 Z' },
  ],
  // open circlet: a wire band and one small gem on top of the veil, never K's filled crown
  circlet: [
    { d: 'M102 92 H138', line: true },
    { d: 'M120 76 L126 84 L120 92 L114 84 Z' },
  ],
  // soft cap: a faceted dome with a plume flicking up to y = 58
  cap: [
    { d: 'M96 108 L98 98 L106 90 H134 L142 98 L144 108 Z' },
    { d: 'M134 96 L146 74 L156 60 L166 54 L164 66 L154 82 L144 98 Z' },
  ],
}

/**
 * Drawn after the garment and before the head: the queen's veil, a hood over the crown that falls
 * behind the shoulders. The head covers its middle, so only a hairline and two locks show.
 */
const HAIR: Partial<Record<CourtHeadgear, readonly CourtShape[]>> = {
  circlet: [{ d: 'M110 70 H130 L150 100 L152 160 L134 166 L128 98 H112 L106 166 L88 160 L90 100 Z' }],
}

const ACCESSORY: Record<CourtAccessory, readonly CourtShape[]> = {
  // upright sword on the suit side, inside the frame rule (x <= 196) and above the corner index
  sword: [
    { d: 'M171 196 V92 L178 78 L185 92 V196 Z' },
    { d: 'M160 196 H196 V204 H160 Z' },
    { d: 'M173 204 H183 V228 H173 Z' },
    { cx: 178, cy: 232, r: 6 },
  ],
  // stem rises from the hand at the shoulder to the flower head, which is the suit emblem itself
  flower: [{ d: 'M150 192 L176 132', line: true }, { cx: 150, cy: 192, r: 6 }],
  none: [],
}

const figure = (rank: CourtRank): readonly CourtShape[] => {
  const meta = COURT_META[rank]
  return [
    GARMENT[meta.shoulders],
    LAPEL[meta.shoulders],
    ...(HAIR[meta.headgear] ?? []),
    COLLAR,
    HEAD,
    ...HEADGEAR[meta.headgear],
    ...ACCESSORY[meta.accessory],
  ]
}

export const COURT_FIGURE: Record<CourtRank, readonly CourtShape[]> = {
  K: figure('K'),
  Q: figure('Q'),
  J: figure('J'),
}

/** One parametric figure; K, Q and J get genuinely different path sets (no recolour). */
export function CourtArt({ rank, suit }: { rank: CourtRank; suit: Suit }) {
  const { emblem } = COURT_META[rank]

  return (
    <g data-court={rank}>
      {COURT_FIGURE[rank].map((shape, index) =>
        'd' in shape ? (
          <path key={index} className={shape.line ? 'court__line' : 'court__ink'} d={shape.d} />
        ) : (
          <circle key={index} className="court__ink" cx={shape.cx} cy={shape.cy} r={shape.r} />
        ),
      )}
      <g transform={`translate(${emblem.x - 12} ${emblem.y - 12})`}>
        <SuitGlyph suit={suit} size={24} />
      </g>
    </g>
  )
}
