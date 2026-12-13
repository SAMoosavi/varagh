import type { ReactNode } from 'react'
import { CardFace, CardFrame, type Card } from '../cards'
import type { SeatPosition } from './Seat'

export interface TrickAreaProps {
  /** Cards on the table, one per seat; the slot follows the seat, never the play order. */
  plays?: ReadonlyArray<{ seat: SeatPosition; card: Card }> | undefined
  /** The table centre: the trump pill lives here and nothing else does (design brief). */
  centre?: ReactNode | undefined
}

const SLOTS = ['north', 'east', 'south', 'west'] as const

/** Four played cards in a tight diamond; cards occlude like a real trick on felt. */
export function TrickArea({ plays = [], centre }: TrickAreaProps) {
  return (
    <div className="trick-area" data-testid="trick-area">
      <div className="trick-area__cluster" data-empty={plays.length === 0}>
        {SLOTS.map((slot) => {
          const played = plays.find((play) => play.seat === slot)
          return (
            <div className="trick-area__slot" data-slot={slot} key={slot}>
              {played ? (
                <CardFrame size={64}>
                  <CardFace card={played.card} />
                </CardFrame>
              ) : null}
            </div>
          )
        })}
        <div className="trick-area__centre">{centre}</div>
      </div>
    </div>
  )
}
