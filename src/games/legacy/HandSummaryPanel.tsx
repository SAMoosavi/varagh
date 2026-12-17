import { formatNumber, formatScore } from '../../i18n/format'
import { t } from '../../i18n'
import { useLocale } from '../../i18n/useLocale'
import { NAME_OF, ofTeam, otherTeam } from '../../game/ring'
import { SEATS, type HandSummary, type Team } from '../../ipc/types'

export interface HandSummaryPanelProps {
  hand: HandSummary
  /** The human's team, so the pairs read "your team – their team" in both directions (AC-12). */
  myTeam: Team
}

/** One hand's arithmetic (AC-19, AC-20 for Hokm; AC-25 for Shelem; AC-10 for Bidel). */
export function HandSummaryPanel({ hand, myTeam }: HandSummaryPanelProps) {
  const locale = useLocale()
  const theirs = otherTeam(myTeam)
  const shelem = hand.shelem
  const bidel = hand.bidel
  // Bidel's hand is four seats, not two teams: the row is the seat and the penalty it took (AC-10).
  if (bidel !== null) {
    return (
      <div className="hand-summary" data-testid="hand-summary-rows">
        <p className="hand-summary__label">{t('summary.bidel.penalty')}</p>
        <dl className="hand-summary__pairs">
          {SEATS.map((seat, index) => (
            <div className="hand-summary__row" key={seat}>
              <dt className="hand-summary__label">{t(NAME_OF[seat])}</dt>
              <dd className="hand-summary__value" dir="ltr">
                {formatNumber(bidel.penalty[index] ?? 0, locale)}
              </dd>
            </div>
          ))}
        </dl>
        {bidel.moon === null ? null : (
          // The moon gives every other seat the whole 26 (AC-11): the shooter is named in words,
          // so the zero beside their name is readable without knowing the rule.
          <p className="hand-summary__kot" data-testid="summary-moon">
            {t('summary.bidel.moon')
              .replace('{name}', t(NAME_OF[bidel.moon]))
              .replace('{value}', formatNumber(26, locale))}
          </p>
        )}
      </div>
    )
  }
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
