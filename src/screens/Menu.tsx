import { setLocale, t } from '../i18n'
import { useLocale } from '../i18n/useLocale'

const DIFFICULTIES = ['easy', 'normal', 'hard'] as const

// Endonyms, shown in their own language in both locales (design brief, Menu).
const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'fa', label: 'فارسی' },
] as const

const DEFAULT_DIFFICULTY = 'normal'

export interface MenuProps {
  onHelp: () => void
}

/** Menu shell. Difficulty is inert until T10 wires it. */
export function Menu({ onHelp }: MenuProps) {
  const locale = useLocale()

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

      <button type="button" className="menu__primary">
        {t('menu.play')}
      </button>

      <div className="menu__settings">
        <div className="segmented" role="group" aria-label={t('menu.difficulty')}>
          {DIFFICULTIES.map((level) => (
            <button
              key={level}
              type="button"
              className="segmented__option"
              aria-disabled="true"
              aria-pressed={level === DEFAULT_DIFFICULTY}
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
