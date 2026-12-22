import './pasur.css'
import { t } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { GameEndProps } from '../registry'
import { DealSummaryPanel } from './Summary'

/** Pasur's end screen: the winner, the two match totals, the last deal and both ways out. */
export function MatchEnd({ view, announcement = '', onReplay, onMenu }: GameEndProps) {
  const locale = useLocale()
  const state = view.state
  if (state.game !== 'pasur') return null
  const won = state.winner === 0

  return (
    <main className="match-end" data-testid="match-end">
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
      <h1 className="match-end__title">{t('matchend.title')}</h1>
      <p className="match-end__winner" data-won={won}>
        {t(won ? 'pasur.won' : 'pasur.lost')}
      </p>

      <div className="match-end__score">
        <p className="match-end__label">{t('matchend.finalScore')}</p>
        <dl className="hand-summary__pairs" data-testid="pasur-totals">
          {([0, 1] as const).map((seat) => (
            <div className="hand-summary__row" key={seat}>
              <dt className="hand-summary__label">
                {seat === 0 ? t('seat.you') : t('pasur.opponent')}
              </dt>
              <dd className="hand-summary__value" dir="ltr">
                {formatNumber(state.scores[seat], locale)}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {state.last_deal === null ? null : (
        <div className="match-end__hand">
          <p className="match-end__label">{t('pasur.lastDeal')}</p>
          <DealSummaryPanel deal={state.last_deal} />
        </div>
      )}

      <div className="match-end__actions">
        <button type="button" className="menu__primary" data-testid="play-again" onClick={onReplay}>
          {t('matchend.replay')}
        </button>
        <button type="button" className="match-end__menu" onClick={onMenu}>
          {t('menu.back')}
        </button>
      </div>
    </main>
  )
}
