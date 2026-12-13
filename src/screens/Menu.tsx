const DIFFICULTIES = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
] as const

const LANGUAGES = [
  { id: 'en', label: 'English', lang: 'en' },
  { id: 'fa', label: 'فارسی', lang: 'fa' },
] as const

const DEFAULT_DIFFICULTY = 'normal'
const DEFAULT_LANGUAGE = 'en'

/** Menu shell. Difficulty, language and Help are inert until T3, T5 and T11 wire them. */
export function Menu() {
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
        Play
      </button>

      <div className="menu__settings">
        <div className="segmented" role="group" aria-label="Bot difficulty">
          {DIFFICULTIES.map((level) => (
            <button
              key={level.id}
              type="button"
              className="segmented__option"
              aria-disabled="true"
              aria-pressed={level.id === DEFAULT_DIFFICULTY}
            >
              {level.label}
            </button>
          ))}
        </div>

        <div className="lang" role="group" aria-label="Language">
          {LANGUAGES.map((language) => (
            <button
              key={language.id}
              type="button"
              className="lang__option"
              aria-disabled="true"
              aria-pressed={language.id === DEFAULT_LANGUAGE}
              lang={language.lang}
            >
              {language.label}
            </button>
          ))}
        </div>
      </div>

      <button type="button" className="menu__help">
        Help
      </button>
    </main>
  )
}
