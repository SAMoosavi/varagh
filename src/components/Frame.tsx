import type { ReactNode } from 'react'
import { Header } from './Header'
import { Scoreboard } from './Scoreboard'

export interface FrameProps {
  title: ReactNode
  /** The header score: the team pair. `null` when the game scores seats instead. */
  score: { yourTeam: number; theirTeam: number } | null
  /** Header start slot: the pause control. */
  back?: ReactNode
  /** Test hook, not content: the view's `seq`, so a spec can prove a refused tap changed nothing. */
  seq?: number | undefined
  /** Test hook: the view's `phase`. */
  phase?: string | undefined
  /** Which game is on the table, so a spec can tell the boards apart. */
  game?: string | undefined
  /** AC-51: while the pause sheet is over the board, the board and its header are inert. */
  inert?: boolean
  children?: ReactNode
}

export function Frame({ title, score, back, seq, phase, game, inert, children }: FrameProps) {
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
      {children}
    </div>
  )
}
