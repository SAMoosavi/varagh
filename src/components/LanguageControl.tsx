import { LANGUAGES, setLocale, t } from '../i18n'
import { useLocale } from '../i18n/useLocale'

/**
 * The en/فارسی control, shared by the menu and the pause sheet (AC-4, AC-50). Switching while a
 * match is paused cannot touch it: the locale lives in `i18n`, the match in `useMatch`.
 */
export function LanguageControl() {
  const locale = useLocale()

  return (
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
  )
}
