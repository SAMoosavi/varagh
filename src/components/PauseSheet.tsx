import { t } from '../i18n'
import { useLocale } from '../i18n/useLocale'

export interface PauseSheetProps {
  onResume: () => void
  onHelp: () => void
  /** Only a live match offers a way back to the menu; the route-only sheet has nowhere to go. */
  onMenu?: () => void
}

/**
 * Pause sheet for a live match (T10) and the route gallery (`#/pause`). Leaving to the menu keeps
 * the match in `useMatch`, so a paused game can be resumed from the board.
 */
export function PauseSheet({ onResume, onHelp, onMenu }: PauseSheetProps) {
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
      {onMenu === undefined ? null : (
        <button type="button" className="pause-sheet__action" onClick={onMenu}>
          {t('menu.back')}
        </button>
      )}
    </section>
  )
}
