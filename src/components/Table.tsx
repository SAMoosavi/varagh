import type { ReactNode } from 'react'
import { HandRail, type HandRailProps } from './HandRail'
import { Header } from './Header'
import { Scoreboard } from './Scoreboard'
import { Seat, type SeatInfo, type SeatPosition } from './Seat'
import { TrickArea, type TrickAreaProps } from './TrickArea'

export interface TableProps {
  title: ReactNode
  seats: Record<SeatPosition, SeatInfo>
  /** The header score: the team pair. `null` in Bidel, which scores four seats, not two teams. */
  score: { yourTeam: number; theirTeam: number } | null
  /** Header start slot: the pause control. */
  back?: ReactNode
  /** Above the trick cluster: the trump pill and nothing else (design brief). */
  pill?: ReactNode
  trick?: TrickAreaProps['plays'] | undefined
  /** The seat that took the trick on the table, while it is held (AC-16). */
  winner?: TrickAreaProps['winner']
  /** Rail slot above the hand: the trump chooser or the hand summary. */
  prompt?: ReactNode
  hand?: HandRailProps['hand'] | undefined
  /** Test hook, not content: the view's `seq`, so a spec can prove a refused tap changed nothing. */
  seq?: number | undefined
  /** Test hook: the view's `phase`, so a spec can tell the auction from the discard. */
  phase?: string | undefined
  /** Which game is on the table, so the renderer's own surfaces can key off it. */
  game?: string | undefined
  /** AC-51: while the pause sheet is over the board, the board and its header are inert. */
  inert?: boolean
}

export function Table({
  title,
  seats,
  score,
  back,
  pill,
  trick,
  winner,
  prompt,
  hand,
  seq,
  phase,
  game,
  inert,
}: TableProps) {
  const yourTeam = seats.south.team

  return (
    <div
      className="table"
      data-testid="table"
      data-seq={seq}
      data-phase={phase}
      data-game={game}
      inert={inert}
    >
      <Header
        back={back}
        title={title}
        score={
          score === null ? null : (
            <Scoreboard yourTeam={score.yourTeam} theirTeam={score.theirTeam} />
          )
        }
      />
      <Seat position="north" {...seats.north} own={seats.north.team === yourTeam} />
      <Seat position="west" {...seats.west} own={seats.west.team === yourTeam} />
      <TrickArea plays={trick} pill={pill} winner={winner} />
      <Seat position="east" {...seats.east} own={seats.east.team === yourTeam} />
      <div className="table__rail">
        <Seat position="south" {...seats.south} own />
        {prompt}
        <HandRail hand={hand} />
      </div>
    </div>
  )
}
