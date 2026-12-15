import { formatNumber } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'
import type { Seat, Team } from '../ipc/types'

/** A seat on this board is the wire's seat: one vocabulary for the engine and the table. */
export type SeatPosition = Seat
export type { Team }

export interface SeatInfo {
  name: string
  team: Team
  tricks: number
  active: boolean
  hakem: boolean
  /** Spoken state, so turn and hākem are never signalled by colour alone. */
  marker: string
}

export interface SeatProps extends SeatInfo {
  position: SeatPosition
  /** Team is a shape, never a colour: your dot is filled, the opponents' is a hollow ring. */
  own: boolean
}

export function Seat({ position, name, tricks, active, hakem, marker, own }: SeatProps) {
  const locale = useLocale()
  return (
    <div
      className="seat"
      data-position={position}
      data-active={active}
      data-hakem={hakem}
      data-testid={`seat-${position}`}
    >
      <span className="seat__dot" data-own={own} aria-hidden="true" />
      <span className="seat__name">{name}</span>
      <span className="seat__tricks" dir="ltr">{formatNumber(tricks, locale)}</span>
      {marker === '' ? null : <span className="visually-hidden">{marker}</span>}
    </div>
  )
}
