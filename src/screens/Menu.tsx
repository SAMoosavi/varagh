import { useState } from 'react'
import { LanguageControl } from '../components/LanguageControl'
import { t } from '../i18n'
import { useLocale } from '../i18n/useLocale'
import { DEFAULT_GAME, GAME_IDS, type GameId } from '../games/registry'
import { DIFFICULTIES, type Difficulty } from '../ipc/types'

// AC-4: the chosen level survives process death, like the language (plan D6 — two storage keys).
const STORE_KEY = 'varagh.difficulty'
// AC-4: the game to open with is the one played most recently, so the menu remembers it too.
const GAME_KEY = 'varagh.game'

const storedDifficulty = (): Difficulty => {
  try {
    const stored = localStorage.getItem(STORE_KEY)
    return DIFFICULTIES.find((level) => level === stored) ?? 'normal'
  } catch {
    return 'normal'
  }
}

const storedGame = (): GameId => {
  try {
    const stored = localStorage.getItem(GAME_KEY)
    return GAME_IDS.find((game) => game === stored) ?? DEFAULT_GAME
  } catch {
    return DEFAULT_GAME
  }
}

/** Written when a match actually starts, so the menu's picker means "played most recently". */
export const rememberGame = (game: GameId): void => {
  try {
    localStorage.setItem(GAME_KEY, game)
  } catch {
    // The choice still applies to this match; only persistence is lost.
  }
}

export interface MenuProps {
  /** A match is already in memory: leaving the board keeps it, so the primary action resumes it. */
  live: boolean
  onResume: () => void
  onPlay: (game: GameId, difficulty: Difficulty) => void
  onHelp: () => void
}

export function Menu({ live, onResume, onPlay, onHelp }: MenuProps) {
  // Subscribes so the menu's own labels follow a switch made in the control below.
  useLocale()
  const [difficulty, setDifficulty] = useState<Difficulty>(storedDifficulty)
  const [game, setGame] = useState<GameId>(storedGame)

  const choose = (level: Difficulty): void => {
    setDifficulty(level)
    try {
      localStorage.setItem(STORE_KEY, level)
    } catch {
      // The choice still applies to this match; only persistence is lost.
    }
  }

  return (
    <main className="menu" data-testid="menu">
      <p className="menu__wordmark">
        <span className="menu__wordmark-fa" lang="fa" dir="rtl">
          ورق
        </span>
        <span className="menu__wordmark-en" lang="en">
          Varagh
        </span>
      </p>

      <button
        type="button"
        className="menu__primary"
        onClick={live ? onResume : () => onPlay(game, difficulty)}
      >
        {t(live ? 'menu.resume' : 'menu.play')}
      </button>

      {live ? (
        // Explicit label, no confirm dialog: a new match is the deliberate second choice.
        <button type="button" className="menu__secondary" onClick={() => onPlay(game, difficulty)}>
          {t('menu.newMatch')}
        </button>
      ) : null}

      <div className="menu__settings">
        <div className="segmented" role="group" aria-label={t('menu.game')}>
          {GAME_IDS.map((option) => (
            <button
              key={option}
              type="button"
              className="segmented__option"
              aria-pressed={option === game}
              onClick={() => setGame(option)}
            >
              {t(`game.${option}`)}
            </button>
          ))}
        </div>

        <div className="segmented" role="group" aria-label={t('menu.difficulty')}>
          {DIFFICULTIES.map((level) => (
            <button
              key={level}
              type="button"
              className="segmented__option"
              aria-pressed={level === difficulty}
              onClick={() => choose(level)}
            >
              {t(`difficulty.${level}`)}
            </button>
          ))}
        </div>

        <LanguageControl />
      </div>

      <button type="button" className="menu__help" onClick={onHelp}>
        {t('menu.help')}
      </button>
    </main>
  )
}
