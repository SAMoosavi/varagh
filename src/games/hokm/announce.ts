import { DICTS, type Key, type Locale } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { LOCAL, NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import type { View } from '../../ipc/types'

/** Fills the dictionary template's `{name}` placeholders (same shape as `cardName`). */
const fill = (key: Key, params: Record<string, string>, locale: Locale): string => {
  let text = DICTS[locale][key]
  for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, value)
  return text
}

/** One sentence for a Hokm view transition, or null when nothing worth saying happened (AC-48). */
export function announcementOf(
  previous: View,
  next: View,
  locale: Locale,
): string | null {
  const before = previous.state
  const after = next.state
  if (before.game !== 'hokm' || after.game !== 'hokm') return null
  const myTeam = TEAM_OF[LOCAL]
  const say = (key: Key): string => DICTS[locale][key]

  if (after.phase === 'match_complete' && before.phase !== 'match_complete') {
    const won = after.winner === myTeam
    return fill(
      won ? 'announce.matchWon' : 'announce.matchLost',
      {
        ours: formatNumber(ofTeam(after.scores, myTeam), locale),
        theirs: formatNumber(ofTeam(after.scores, otherTeam(myTeam)), locale),
      },
      locale,
    )
  }

  if (after.phase === 'hand_complete' && before.phase !== 'hand_complete') {
    const hand = after.last_hand
    if (hand === null) return null
    return fill(
      'announce.hand',
      {
        ours: formatNumber(ofTeam(hand.tricks, myTeam), locale),
        theirs: formatNumber(ofTeam(hand.tricks, otherTeam(myTeam)), locale),
        ourScore: formatNumber(ofTeam(after.scores, myTeam), locale),
        theirScore: formatNumber(ofTeam(after.scores, otherTeam(myTeam)), locale),
      },
      locale,
    )
  }

  if (before.trump === null && after.trump !== null) {
    return fill('announce.trump', { suit: say(`suit.${after.trump}`) }, locale)
  }

  if (before.trick !== null && after.trick === null && after.last_trick !== null) {
    const { winner } = after.last_trick
    const team = TEAM_OF[winner] === myTeam ? say('announce.teamYou') : say('announce.teamThem')
    return fill(
      'announce.trick',
      {
        seat: say(NAME_OF[winner]),
        team,
        tricks: formatNumber(ofTeam(after.tricks_won, TEAM_OF[winner]), locale),
      },
      locale,
    )
  }

  const turn = after.phase === 'trump_call' || after.phase === 'playing'
  if (turn && after.current === LOCAL && before.current !== LOCAL) {
    return say('announce.yourTurn')
  }

  return null
}
