import type { ReactNode } from 'react'
import { Seat, type SeatPosition, type SeatView } from './Seat'

export interface SeatsProps {
  /** Zero to six seats, placed by their `side`; the shell never assumes four. */
  seats: readonly SeatView[]
  /** Centre of the table, between the side seats (the trick on a trick table). */
  center?: ReactNode
  /** Below the centre: the prompt slot and the hand, after the south seat. */
  rail?: ReactNode
}

export function Seats({ seats, center, rail }: SeatsProps) {
  const at = (side: SeatPosition) =>
    seats
      .filter((seat) => seat.side === side)
      .map((seat, index) => <Seat key={`${seat.side}-${index}`} {...seat} />)

  return (
    <>
      {at('north')}
      {at('west')}
      {center}
      {at('east')}
      <div className="table__rail">
        {at('south')}
        {rail}
      </div>
    </>
  )
}
