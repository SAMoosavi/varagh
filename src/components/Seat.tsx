import { formatNumber } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'

export type Team = 'a' | 'b'
export type SeatPosition = 'north' | 'east' | 'south' | 'west'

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
      <span className="seat__tricks">{formatNumber(tricks, locale)}</span>
      {marker === '' ? null : <span className="visually-hidden">{marker}</span>}
    </div>
  )
}
