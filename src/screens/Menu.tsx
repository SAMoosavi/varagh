import { useState } from 'react'
import { setLocale, t } from '../i18n'
import { useLocale } from '../i18n/useLocale'
import { DIFFICULTIES, type Difficulty } from '../ipc/types'

// Endonyms, shown in their own language in both locales (design brief, Menu).
const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'fa', label: 'فارسی' },
] as const

// AC-4: the chosen level survives process death, like the language (plan D6 — two storage keys).
const STORE_KEY = 'varagh.difficulty'

const storedDifficulty = (): Difficulty => {
  try {
    const stored = localStorage.getItem(STORE_KEY)
    return DIFFICULTIES.find((level) => level === stored) ?? 'normal'
  } catch {
    return 'normal'
  }
}

export interface MenuProps {
  /** A match is already in memory: leaving the board keeps it, so the primary action resumes it. */
  live: boolean
  onResume: () => void
  onPlay: (difficulty: Difficulty) => void
  onHelp: () => void
}

export function Menu({ live, onResume, onPlay, onHelp }: MenuProps) {
  const locale = useLocale()
  const [difficulty, setDifficulty] = useState<Difficulty>(storedDifficulty)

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
        onClick={live ? onResume : () => onPlay(difficulty)}
      >
        {t(live ? 'menu.resume' : 'menu.play')}
      </button>

      {live ? (
        // Explicit label, no confirm dialog: a new match is the deliberate second choice.
        <button type="button" className="menu__secondary" onClick={() => onPlay(difficulty)}>
          {t('menu.newMatch')}
        </button>
      ) : null}

      <div className="menu__settings">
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

        <div className="lang" role="group" aria-label={t('menu.language')}>
          {LANGUAGES.map((language) => (
            <button
              key={language.id}
              type="button"
              className="lang__option"
              aria-pressed={language.id === locale}
              lang={language.id}
              onClick={() => setLocale(language.id)}
            >
              {language.label}
            </button>
          ))}
        </div>
      </div>

      <button type="button" className="menu__help" onClick={onHelp}>
        {t('menu.help')}
      </button>
    </main>
  )
}
