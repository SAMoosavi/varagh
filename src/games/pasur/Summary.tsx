import { t, type Key } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { DealScore, DealSummary } from '../registry'

const breakdown: ReadonlyArray<[Key, (score: DealScore) => number]> = [
  ['pasur.summary.clubs', (score) => score.club_points],
  ['pasur.summary.aces', (score) => score.aces],
  ['pasur.summary.jacks', (score) => score.jacks],
  ['pasur.summary.twoClubs', (score) => score.two_club_points],
  ['pasur.summary.tenDiamonds', (score) => score.ten_diamond_points],
  ['pasur.summary.surs', (score) => score.sur_points],
]

export interface DealSummaryProps {
  deal: DealSummary
}

/** Pasur's two seat columns: the deal points, match total and the breakdown a player can check. */
export function DealSummaryPanel({ deal }: DealSummaryProps) {
  const locale = useLocale()
  return (
    <div className="pasur-summary" data-testid="pasur-summary-rows">
      <div className="pasur-summary__grid">
        {([0, 1] as const).map((seat) => {
          const score = deal.scores[seat]
          const name = seat === 0 ? t('seat.you') : t('pasur.opponent')
          return (
            <div className="pasur-summary__col" key={seat} data-testid={`deal-score-${seat}`}>
              <p className="pasur-summary__name">{name}</p>
              <dl className="hand-summary__pairs">
                <div className="hand-summary__row">
                  <dt className="hand-summary__label">{t('pasur.summary.total')}</dt>
                  <dd className="hand-summary__value" dir="ltr">
                    {formatNumber(score.total, locale)}
                  </dd>
                </div>
                <div className="hand-summary__row">
                  <dt className="hand-summary__label">{t('pasur.summary.match')}</dt>
                  <dd className="hand-summary__value" dir="ltr">
                    {formatNumber(deal.totals[seat], locale)}
                  </dd>
                </div>
                {breakdown.map(([key, value]) => (
                  <div className="hand-summary__row" key={key}>
                    <dt className="hand-summary__label">{t(key)}</dt>
                    <dd className="hand-summary__value" dir="ltr">
                      {formatNumber(value(score), locale)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )
        })}
      </div>
    </div>
  )
}
