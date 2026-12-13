import { formatScore } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'

export interface ScoreboardProps {
  yourTeam: number
  theirTeam: number
}

/** Bidi island: always reads your team then their team, in both locales. En dash per AC-12. */
export function Scoreboard({ yourTeam, theirTeam }: ScoreboardProps) {
  const locale = useLocale()
  return (
    <p className="scoreboard" dir="ltr" data-testid="scoreboard">
      {formatScore(yourTeam, theirTeam, locale)}
    </p>
  )
}
