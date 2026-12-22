import { formatNumber } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'
import type { Seat } from '../game/ring'

/** A seat on this board is the wire's seat: one vocabulary for the engine and the table. */
export type SeatPosition = Seat

export interface SeatView {
  side: SeatPosition
  name: string
  tricks: number
  active: boolean
  /** A wordless mark (the caller's meaning): underlined, never a colour alone (AC-37). */
  mark: boolean
  /** Spoken state, so turn and mark are never signalled by colour alone. */
  marker: string
  /** Team is a shape, never a colour: your dot is filled, the opponents' is a hollow ring. */
  own: boolean
}

export function Seat({ side, name, tricks, active, mark, marker, own }: SeatView) {
  const locale = useLocale()
  return (
    <div
      className="seat"
      data-position={side}
      data-active={active}
      data-mark={mark}
      data-testid={`seat-${side}`}
    >
      <span className="seat__dot" data-own={own} aria-hidden="true" />
      <span className="seat__name">{name}</span>
      <span className="seat__tricks" dir="ltr">{formatNumber(tricks, locale)}</span>
      {marker === '' ? null : <span className="visually-hidden">{marker}</span>}
    </div>
  )
}
