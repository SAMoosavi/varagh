import { formatScore } from '../i18n/format'
import { t } from '../i18n'
import { useLocale } from '../i18n/useLocale'
import { ofTeam, otherTeam } from '../game/seats'
import type { HandSummary, Team } from '../ipc/types'

export interface HandSummaryPanelProps {
  hand: HandSummary
  /** The human's team, so the pairs read "your team – their team" in both directions (AC-12). */
  myTeam: Team
}

/** Tricks, points and the kot label of one finished hand (AC-19, AC-20). */
export function HandSummaryPanel({ hand, myTeam }: HandSummaryPanelProps) {
  const locale = useLocale()
  const theirs = otherTeam(myTeam)
  const rows = [
    { label: t('summary.tricks'), pair: hand.tricks },
    { label: t('summary.points'), pair: hand.points },
  ]

  return (
    <div className="hand-summary" data-testid="hand-summary-rows">
      <dl className="hand-summary__pairs">
        {rows.map((row) => (
          <div className="hand-summary__row" key={row.label}>
            <dt className="hand-summary__label">{row.label}</dt>
            <dd className="hand-summary__value" dir="ltr">
              {formatScore(ofTeam(row.pair, myTeam), ofTeam(row.pair, theirs), locale)}
            </dd>
          </div>
        ))}
      </dl>
      {hand.kot === null ? null : (
        <p className="hand-summary__kot">
          {hand.kot === 'kot' ? t('score.kot') : t('score.hakemKoti')}
        </p>
      )}
    </div>
  )
}
