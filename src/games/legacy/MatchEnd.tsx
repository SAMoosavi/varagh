import { Scoreboard } from '../../components/Scoreboard'
import { HandSummaryPanel } from './HandSummaryPanel'
import { NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import { t } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import { SEATS, type MatchView } from '../../ipc/types'

export interface MatchEndProps {
  view: MatchView
  /** AC-48: the final-result sentence, spoken from this surface's status region. */
  announcement?: string | undefined
  onReplay: () => void
  onMenu: () => void
}

/** AC-22: winner, final score, the hand it was won on, and the two ways out. */
export function MatchEnd({ view, announcement = '', onReplay, onMenu }: MatchEndProps) {
  const locale = useLocale()
  const myTeam = TEAM_OF[view.you]
  const hand = view.last_hand
  // Bidel names a seat, never a team: `bidel_winner === null` at `match_complete` is a draw (AC-13).
  const bidel = view.game === 'bidel'
  const won = bidel ? view.bidel_winner === view.you : view.winner === myTeam
  const verdict = bidel
    ? view.bidel_winner === null
      ? t('matchend.drawn')
      : t('matchend.bidelWon').replace('{name}', t(NAME_OF[view.bidel_winner]))
    : won
      ? t('matchend.won')
      : t('matchend.lost')

  return (
    <main className="match-end" data-testid="match-end">
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
      <h1 className="match-end__title">{t('matchend.title')}</h1>
      <p className="match-end__winner" data-won={won}>
        {verdict}
      </p>

      <div className="match-end__score">
        <p className="match-end__label">{t('matchend.finalScore')}</p>
        {bidel ? (
          // Four totals, the lowest named above: a Bidel end screen never shows a team score (AC-13).
          <dl className="hand-summary__pairs" data-testid="bidel-totals">
            {SEATS.map((seat, index) => (
              <div className="hand-summary__row" key={seat}>
                <dt className="hand-summary__label">{t(NAME_OF[seat])}</dt>
                <dd className="hand-summary__value" dir="ltr">
                  {formatNumber(view.penalties[index] ?? 0, locale)}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <Scoreboard
            yourTeam={ofTeam(view.scores, myTeam)}
            theirTeam={ofTeam(view.scores, otherTeam(myTeam))}
          />
        )}
      </div>

      {hand === null ? null : (
        <div className="match-end__hand">
          <p className="match-end__label">{t('matchend.hand')}</p>
          <HandSummaryPanel hand={hand} myTeam={myTeam} />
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
