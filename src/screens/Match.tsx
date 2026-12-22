import { useEffect, useRef } from 'react'
import { PauseSheet } from '../components/PauseSheet'
import { useAnnouncement } from '../game/useAnnouncement'
import { announcementOf as legacyAnnouncementOf } from '../games/legacy/announce'
import { LegacyBoard } from '../games/legacy/LegacyBoard'
import { MatchEnd as LegacyMatchEnd } from '../games/legacy/MatchEnd'
import { REGISTRY } from '../games/registry'
import type { Match as MatchState } from '../game/useMatch'
import { t } from '../i18n'

export interface MatchProps {
  match: MatchState
  onMenu: () => void
  onHelp: () => void
}

export function Match({ match, onMenu, onHelp }: MatchProps) {
  const view = match.view
  // The pause lasts exactly as long as the board does: leaving (menu, Help) drops it (AC-52).
  const { setPaused } = match
  useEffect(() => () => setPaused(false), [setPaused])
  // AC-51: Resume gives focus back to the control that opened the sheet, once the board is no longer
  // inert — a focus call on an inert element is dropped, so this cannot live in the sheet's cleanup.
  const pauseButton = useRef<HTMLButtonElement>(null)
  const wasPaused = useRef(false)
  useEffect(() => {
    if (wasPaused.current && !match.paused) pauseButton.current?.focus()
    wasPaused.current = match.paused
  }, [match.paused])
  // AC-48: one sentence per transition, rendered in the single polite status region below. The hook
  // runs before the early returns so the final result is announced on the MatchEnd surface too.
  // A game with no registry entry yet keeps its legacy announcer.
  const entry = view === null ? null : REGISTRY[view.game]
  const announcement = useAnnouncement(view, entry?.announce ?? legacyAnnouncementOf)

  // Between Play and the first view there is no match *yet*: a quiet wait, not the dead end.
  if (view === null && match.starting) {
    return (
      <main className="match-empty" data-testid="match-dealing" aria-busy="true">
        <p className="match-empty__text">{t('match.dealing')}</p>
      </main>
    )
  }

  if (view === null) {
    return (
      <main className="match-empty" data-testid="match-empty">
        <p className="match-empty__text">
          {match.error === null ? t('match.noMatch') : t('match.error')}
        </p>
        <button type="button" className="menu__primary" onClick={onMenu}>
          {t('menu.back')}
        </button>
      </main>
    )
  }

  if (view.phase === 'match_complete') {
    const End = entry?.MatchEnd ?? LegacyMatchEnd
    return (
      <End
        view={view}
        announcement={announcement}
        onReplay={() => match.start(view.game, view.difficulty)}
        onMenu={onMenu}
      />
    )
  }

  const Board = entry?.Board

  return (
    <>
      {/* AC-48: one polite status region for the whole board; errors use the alert above instead. */}
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
      {Board === undefined ? (
        <LegacyBoard match={match} view={view} pauseRef={pauseButton} />
      ) : (
        <Board match={match} view={view} pauseRef={pauseButton} />
      )}

      {match.paused ? (
        <div className="match-overlay">
          <PauseSheet
            onResume={() => match.setPaused(false)}
            onHelp={onHelp}
            onMenu={onMenu}
          />
        </div>
      ) : null}
    </>
  )
}
