import { Scoreboard } from '../components/Scoreboard'
import { HandSummaryPanel } from '../components/HandSummaryPanel'
import { ofTeam, otherTeam, TEAM_OF } from '../game/seats'
import { t } from '../i18n'
import { useLocale } from '../i18n/useLocale'
import type { MatchView } from '../ipc/types'

export interface MatchEndProps {
  view: MatchView
  /** AC-48: the final-result sentence, spoken from this surface's status region. */
  announcement?: string | undefined
  onReplay: () => void
  onMenu: () => void
}

/** AC-22: winner, final score, the hand it was won on, and the two ways out. */
export function MatchEnd({ view, announcement = '', onReplay, onMenu }: MatchEndProps) {
  useLocale()
  const myTeam = TEAM_OF[view.you]
  const won = view.winner === myTeam
  const hand = view.last_hand

  return (
    <main className="match-end" data-testid="match-end">
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
      <h1 className="match-end__title">{t('matchend.title')}</h1>
      <p className="match-end__winner" data-won={won}>
        {won ? t('matchend.won') : t('matchend.lost')}
      </p>

      <div className="match-end__score">
        <p className="match-end__label">{t('matchend.finalScore')}</p>
        <Scoreboard
          yourTeam={ofTeam(view.scores, myTeam)}
          theirTeam={ofTeam(view.scores, otherTeam(myTeam))}
        />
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
