import { NAME_OF, ofTeam, otherTeam } from '../../game/ring'
import { t } from '../../i18n'
import { formatNumber, formatScore } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { HandSummary, Team } from '../../ipc/types'

export interface SummaryProps {
  hand: HandSummary
  /** The human's team, so the pairs read "your team – their team" in both directions (AC-12). */
  myTeam: Team
}

/** One Shelem hand's arithmetic (AC-25): the two halves a player can check and the scoreboard gain. */
export function Summary({ hand, myTeam }: SummaryProps) {
  const locale = useLocale()
  const theirs = otherTeam(myTeam)
  const shelem = hand.shelem
  // Shelem breaks the award into the two halves a player can check: card points and trick points,
  // and then the hand score the scoreboard actually gained (AC-25).
  const rows =
    shelem === null
      ? [
          { label: t('summary.tricks'), pair: hand.tricks },
          { label: t('summary.points'), pair: hand.points },
        ]
      : [
          { label: t('summary.tricks'), pair: hand.tricks },
          { label: t('summary.shelem.cardPoints'), pair: shelem.card_points },
          { label: t('summary.shelem.trickPoints'), pair: shelem.trick_points },
          { label: t('summary.shelem.score'), pair: hand.points },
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
      {shelem === null ? null : (
        <p className="hand-summary__contract" data-testid="summary-contract">
          <span>
            {t('summary.shelem.bid')} <span dir="ltr">{formatNumber(shelem.bid, locale)}</span> ·{' '}
            {t(NAME_OF[shelem.declarer])}
          </span>
          {/* A word, never a colour: the contract's result is readable in greyscale (AC-42). */}
          <span data-made={shelem.made}>
            {shelem.made ? t('summary.shelem.made') : t('summary.shelem.failed')}
          </span>
        </p>
      )}
      {shelem?.slam === true ? (
        <p className="hand-summary__kot">{t('summary.shelem.slam')}</p>
      ) : null}
    </div>
  )
}
