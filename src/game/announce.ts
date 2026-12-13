import { useEffect, useRef, useState } from 'react'
import { t, type Key, type Locale } from '../i18n'
import { formatNumber } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'
import type { MatchView } from '../ipc/types'
import { NAME_OF, ofTeam, otherTeam, TEAM_OF } from './seats'

/** The dictionary template owns the sentence; this fills its one or two names (as `cardName` does). */
const fill = (key: Key, params: Record<string, string>): string => {
  let text = t(key)
  for (const [name, value] of Object.entries(params)) text = text.replace(`{${name}}`, value)
  return text
}

/** One sentence for a view transition, or null when nothing worth saying happened (AC-48). */
export function announcementOf(
  previous: MatchView,
  next: MatchView,
  locale: Locale,
): string | null {
  const myTeam = TEAM_OF[next.you]

  if (next.phase === 'match_complete' && previous.phase !== 'match_complete') {
    const won = next.winner === myTeam
    return fill(won ? 'announce.matchWon' : 'announce.matchLost', {
      ours: formatNumber(ofTeam(next.scores, myTeam), locale),
      theirs: formatNumber(ofTeam(next.scores, otherTeam(myTeam)), locale),
    })
  }

  if (next.phase === 'hand_complete' && previous.phase !== 'hand_complete') {
    const hand = next.last_hand
    if (hand === null) return null
    return fill('announce.hand', {
      ours: formatNumber(ofTeam(hand.tricks, myTeam), locale),
      theirs: formatNumber(ofTeam(hand.tricks, otherTeam(myTeam)), locale),
      ourScore: formatNumber(ofTeam(next.scores, myTeam), locale),
      theirScore: formatNumber(ofTeam(next.scores, otherTeam(myTeam)), locale),
    })
  }

  if (previous.trump === null && next.trump !== null) {
    return fill('announce.trump', { suit: t(`suit.${next.trump}`) })
  }

  if (previous.trick !== null && next.trick === null && next.last_trick !== null) {
    const { winner } = next.last_trick
    const team = TEAM_OF[winner] === myTeam ? t('announce.teamYou') : t('announce.teamThem')
    return fill('announce.trick', {
      seat: t(NAME_OF[winner]),
      team,
      tricks: formatNumber(ofTeam(next.tricks_won, TEAM_OF[winner]), locale),
    })
  }

  const turn = next.phase === 'trump_call' || next.phase === 'playing'
  if (turn && next.current === next.you && previous.current !== next.you) {
    return t('announce.yourTurn')
  }

  return null
}

/**
 * The last sentence worth speaking. Empty until a transition happens, so a board that mounts on a
 * live view is not read out; the caller renders it in one polite status region.
 */
export function useAnnouncement(view: MatchView | null): string {
  const locale = useLocale()
  const [text, setText] = useState('')
  const previous = useRef<MatchView | null>(null)
  const spoken = useRef('')

  useEffect(() => {
    const before = previous.current
    previous.current = view
    if (view === null || before === null) return
    const sentence = announcementOf(before, view, locale)
    // Repeating the same sentence is noise (AC-48): say it once, until something else happens.
    if (sentence === null || sentence === spoken.current) return
    spoken.current = sentence
    setText(sentence)
  }, [locale, view])

  return text
}
