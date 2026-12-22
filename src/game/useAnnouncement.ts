import { useState } from 'react'
import type { Locale } from '../i18n'
import { useLocale } from '../i18n/useLocale'
import type { MatchView } from '../ipc/types'

export type Announce = (previous: MatchView, next: MatchView, locale: Locale) => string | null

/** The transition behind the last sentence, kept so a language switch re-says it in the new one. */
interface Transition {
  before: MatchView
  after: MatchView
}

/**
 * The last sentence worth speaking. Empty until a transition happens, so a board that mounts on a
 * live view is not read out; the caller renders it in one polite status region.
 *
 * The transition is derived during render from the previous view, which is React's own pattern for
 * "information from previous renders" (an effect would blank the region for a frame on every
 * view, and a language switch must re-say the sentence in the new language).
 */
export function useAnnouncement(view: MatchView | null, announce: Announce | null): string {
  const locale = useLocale()
  const [last, setLast] = useState<Transition | null>(null)
  const [seen, setSeen] = useState<MatchView | null>(null)

  const text = last === null || announce === null ? '' : (announce(last.before, last.after, locale) ?? '')

  if (view !== seen) {
    setSeen(view)
    // A new match after a finished one is a fresh board, not a transition to narrate. Hand 1 with
    // no action taken yet says that without naming any game's opening phase.
    if (view !== null && seen !== null && announce !== null) {
      if (view.hand_no === 1 && view.seq === 0) setLast(null)
      else if (announce(seen, view, locale) !== null) setLast({ before: seen, after: view })
    }
  }

  return text
}
