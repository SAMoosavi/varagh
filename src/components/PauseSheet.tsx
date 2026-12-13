import { t } from '../i18n'
import { useLocale } from '../i18n/useLocale'

export interface PauseSheetProps {
  onResume: () => void
  onHelp: () => void
}

/**
 * Presentational entry points only: T11 wires it to a live match. Until then it is reachable from
 * the route gallery (`#/pause`), never invented as part of a match screen.
 */
export function PauseSheet({ onResume, onHelp }: PauseSheetProps) {
  useLocale()

  return (
    <section
      className="pause-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
      data-testid="pause-sheet"
    >
      <h2 className="pause-sheet__title" id="pause-title">
        {t('pause.title')}
      </h2>
      <button
        type="button"
        className="pause-sheet__action pause-sheet__action--resume"
        onClick={onResume}
      >
        {t('pause.resume')}
      </button>
      <button type="button" className="pause-sheet__action" onClick={onHelp}>
        {t('menu.help')}
      </button>
    </section>
  )
}
