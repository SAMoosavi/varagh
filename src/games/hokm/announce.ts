import { DICTS, type Key, type Locale } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import type { MatchView } from '../../ipc/types'

/** Fills the dictionary template's `{name}` placeholders (same shape as `cardName`). */
const fill = (key: Key, params: Record<string, string>, locale: Locale): string => {
  let text = DICTS[locale][key]
  for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, value)
  return text
}

/** One sentence for a Hokm view transition, or null when nothing worth saying happened (AC-48). */
export function announcementOf(
  previous: MatchView,
  next: MatchView,
  locale: Locale,
): string | null {
  const myTeam = TEAM_OF[next.you]
  const say = (key: Key): string => DICTS[locale][key]

  if (next.phase === 'match_complete' && previous.phase !== 'match_complete') {
    const won = next.winner === myTeam
    return fill(
      won ? 'announce.matchWon' : 'announce.matchLost',
      {
        ours: formatNumber(ofTeam(next.scores, myTeam), locale),
        theirs: formatNumber(ofTeam(next.scores, otherTeam(myTeam)), locale),
      },
      locale,
    )
  }

  if (next.phase === 'hand_complete' && previous.phase !== 'hand_complete') {
    const hand = next.last_hand
    if (hand === null) return null
    return fill(
      'announce.hand',
      {
        ours: formatNumber(ofTeam(hand.tricks, myTeam), locale),
        theirs: formatNumber(ofTeam(hand.tricks, otherTeam(myTeam)), locale),
        ourScore: formatNumber(ofTeam(next.scores, myTeam), locale),
        theirScore: formatNumber(ofTeam(next.scores, otherTeam(myTeam)), locale),
      },
      locale,
    )
  }

  if (previous.trump === null && next.trump !== null) {
    return fill('announce.trump', { suit: say(`suit.${next.trump}`) }, locale)
  }

  if (previous.trick !== null && next.trick === null && next.last_trick !== null) {
    const { winner } = next.last_trick
    const team = TEAM_OF[winner] === myTeam ? say('announce.teamYou') : say('announce.teamThem')
    return fill(
      'announce.trick',
      {
        seat: say(NAME_OF[winner]),
        team,
        tricks: formatNumber(ofTeam(next.tricks_won, TEAM_OF[winner]), locale),
      },
      locale,
    )
  }

  const turn = next.phase === 'trump_call' || next.phase === 'playing'
  if (turn && next.current === next.you && previous.current !== next.you) {
    return say('announce.yourTurn')
  }

  return null
}
