import { useEffect, useRef } from 'react'
import { LanguageControl } from './LanguageControl'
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
  const sheet = useRef<HTMLElement>(null)
  const resume = useRef<HTMLButtonElement>(null)

  // AC-51: focus enters the sheet at Resume. Restoring it belongs to the surface that opened the
  // sheet (Match), because until the board loses `inert` a focus call on it is ignored.
  useEffect(() => {
    resume.current?.focus()
  }, [])

  // AC-51: Escape resumes, and Tab/Shift+Tab cycle only through the sheet's own controls.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onResume()
        return
      }
      if (event.key !== 'Tab') return
      const controls = [...(sheet.current?.querySelectorAll<HTMLElement>('button') ?? [])]
      if (controls.length === 0) return
      const at = controls.indexOf(document.activeElement as HTMLElement)
      const step = event.shiftKey ? -1 : 1
      const focusable = at < 0 ? (event.shiftKey ? controls.length - 1 : 0) : (at + step + controls.length) % controls.length
      event.preventDefault()
      controls[focusable]?.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onResume])

  return (
    <section
      ref={sheet}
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
        ref={resume}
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
      <LanguageControl />
    </section>
  )
}
