import type { ReactNode } from 'react'
import { CardFace, CardFrame, type Card } from '../cards'
import type { SeatPosition } from './Seat'

export interface TrickAreaProps {
  /** Cards on the table, one per seat; the slot follows the seat, never the play order. */
  plays?: ReadonlyArray<{ seat: SeatPosition; card: Card }> | undefined
  /** The trump pill: a sibling above the cluster, never on top of a played card (design brief). */
  pill?: ReactNode | undefined
  /** The seat that took the trick being held: its slot keeps the gold outline until the hold ends. */
  winner?: SeatPosition | null | undefined
}

const SLOTS = ['north', 'east', 'south', 'west'] as const

/** Four played cards in a tight diamond; cards occlude like a real trick on felt. */
export function TrickArea({ plays = [], pill, winner = null }: TrickAreaProps) {
  return (
    <div className="trick-area" data-testid="trick-area">
      {pill === undefined ? null : pill}
      <div className="trick-area__cluster" data-empty={plays.length === 0}>
        {SLOTS.map((slot) => {
          const played = plays.find((play) => play.seat === slot)
          return (
            <div
              className="trick-area__slot"
              data-slot={slot}
              data-winner={played !== undefined && winner === slot}
              key={slot}
            >
              {played ? (
                <CardFrame size={64}>
                  <CardFace card={played.card} />
                </CardFrame>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
