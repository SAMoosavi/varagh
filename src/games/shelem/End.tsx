import { Scoreboard } from '../../components/Scoreboard'
import { LOCAL, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import { t } from '../../i18n'
import { useLocale } from '../../i18n/useLocale'
import type { GameEndProps } from '../registry'
import { Summary } from './Summary'

/** AC-22: winner, final score, the hand it was won on, and the two ways out. */
export function End({ view, announcement = '', onReplay, onMenu }: GameEndProps) {
  useLocale()
  const state = view.state
  if (state.game !== 'shelem') return null
  const myTeam = TEAM_OF[LOCAL]
  const hand = state.last_hand
  const won = state.winner === myTeam
  const verdict = won ? t('matchend.won') : t('matchend.lost')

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
        <Scoreboard
          yourTeam={ofTeam(state.scores, myTeam)}
          theirTeam={ofTeam(state.scores, otherTeam(myTeam))}
        />
      </div>

      {hand === null ? null : (
        <div className="match-end__hand">
          <p className="match-end__label">{t('matchend.hand')}</p>
          <Summary hand={hand} myTeam={myTeam} />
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
