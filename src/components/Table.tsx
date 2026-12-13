import { HandRail } from './HandRail'
import { Header } from './Header'
import { Scoreboard } from './Scoreboard'
import { Seat, type SeatInfo, type SeatPosition } from './Seat'
import { TrickArea } from './TrickArea'

export interface TableProps {
  title: string
  seats: Record<SeatPosition, SeatInfo>
  score: { yourTeam: number; theirTeam: number }
}

export function Table({ title, seats, score }: TableProps) {
  const yourTeam = seats.south.team

  return (
    <div className="table" data-testid="table">
      <Header
        title={title}
        score={<Scoreboard yourTeam={score.yourTeam} theirTeam={score.theirTeam} />}
      />
      <Seat position="north" {...seats.north} own={seats.north.team === yourTeam} />
      <Seat position="west" {...seats.west} own={seats.west.team === yourTeam} />
      <TrickArea />
      <Seat position="east" {...seats.east} own={seats.east.team === yourTeam} />
      <div className="table__rail">
        <Seat position="south" {...seats.south} own />
        <HandRail />
      </div>
    </div>
  )
}
