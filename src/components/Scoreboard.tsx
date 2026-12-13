export interface ScoreboardProps {
  yourTeam: number
  theirTeam: number
}

/** Bidi island: always reads yourTeam then theirTeam, in both locales. En dash per AC-12. */
export function Scoreboard({ yourTeam, theirTeam }: ScoreboardProps) {
  return (
    <p className="scoreboard" dir="ltr" data-testid="scoreboard">
      <span className="scoreboard__value">{yourTeam}</span>
      <span className="scoreboard__sep" aria-hidden="true">
        {'\u2009\u2013\u2009'}
      </span>
      <span className="scoreboard__value">{theirTeam}</span>
    </p>
  )
}
