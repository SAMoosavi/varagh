import { formatNumber } from '../../i18n/format'
import { t } from '../../i18n'
import { useLocale } from '../../i18n/useLocale'
import { NAME_OF } from '../../game/ring'
import type { HandSummary } from '../../ipc/types'
import { SEAT_ORDER } from './seats'

export interface HandSummaryPanelProps {
  hand: HandSummary
}

/** Bidel's hand summary: four seats and the penalty each took, never a team row (AC-10, AC-13). */
export function HandSummaryPanel({ hand }: HandSummaryPanelProps) {
  const locale = useLocale()
  const bidel = hand.bidel
  if (bidel === null) return null
  return (
    <div className="hand-summary" data-testid="hand-summary-rows">
      <p className="hand-summary__label">{t('summary.bidel.penalty')}</p>
      <dl className="hand-summary__pairs">
        {SEAT_ORDER.map((seat, index) => (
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
