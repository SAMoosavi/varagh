import type { ReactNode } from 'react'
import { HandRail, type HandRailProps } from './HandRail'
import { Header } from './Header'
import { Scoreboard } from './Scoreboard'
import { Seat, type SeatInfo, type SeatPosition } from './Seat'
import { TrickArea, type TrickAreaProps } from './TrickArea'

export interface TableProps {
  title: string
  seats: Record<SeatPosition, SeatInfo>
  score: { yourTeam: number; theirTeam: number }
  /** Header start slot: the pause control. */
  back?: ReactNode
  /** Centre of the trick: the trump pill and nothing else (design brief). */
  centre?: ReactNode
  trick?: TrickAreaProps['plays'] | undefined
  /** Rail slot above the hand: the trump chooser or the hand summary. */
  prompt?: ReactNode
  hand?: HandRailProps['hand'] | undefined
  /** Test hook, not content: the view's `seq`, so a spec can prove a refused tap changed nothing. */
  seq?: number | undefined
}

export function Table({ title, seats, score, back, centre, trick, prompt, hand, seq }: TableProps) {
  const yourTeam = seats.south.team

  return (
    <div className="table" data-testid="table" data-seq={seq}>
      <Header
        back={back}
        title={title}
        score={<Scoreboard yourTeam={score.yourTeam} theirTeam={score.theirTeam} />}
      />
      <Seat position="north" {...seats.north} own={seats.north.team === yourTeam} />
      <Seat position="west" {...seats.west} own={seats.west.team === yourTeam} />
      <TrickArea plays={trick} centre={centre} />
      <Seat position="east" {...seats.east} own={seats.east.team === yourTeam} />
      <div className="table__rail">
        <Seat position="south" {...seats.south} own />
        {prompt}
        <HandRail hand={hand} />
      </div>
    </div>
  )
}
