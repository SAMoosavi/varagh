import { LOCAL, NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import { DICTS, type Key, type Locale } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import type { View } from '../../ipc/types'

/** The dictionary template owns the sentence; this fills its one or two names (as `cardName` does).
 *  The locale is explicit because a sentence must be spoken in the language the player chose, not in
 *  whatever `t()` happens to hold at the moment of a switch. */
const fill = (key: Key, params: Record<string, string>, locale: Locale): string => {
  let text = DICTS[locale][key]
  for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, value)
  return text
}

/** One sentence for a view transition, or null when nothing worth saying happened (AC-48). */
export function announcementOf(
  previous: View,
  next: View,
  locale: Locale,
): string | null {
  const before = previous.state
  const after = next.state
  if (before.game !== 'shelem' || after.game !== 'shelem') return null
  const myTeam = TEAM_OF[LOCAL]
  const say = (key: Key): string => DICTS[locale][key]

  if (after.phase === 'match_complete' && before.phase !== 'match_complete') {
    const won = after.winner === myTeam
    return fill(won ? 'announce.matchWon' : 'announce.matchLost', {
      ours: formatNumber(ofTeam(after.scores, myTeam), locale),
      theirs: formatNumber(ofTeam(after.scores, otherTeam(myTeam)), locale),
    }, locale)
  }

  if (after.phase === 'hand_complete' && before.phase !== 'hand_complete') {
    const hand = after.last_hand
    if (hand === null) return null
    // Shelem's hand is a contract, so its result is the news: made, failed, and a slam if it was
    // one (AC-41). No card is ever named.
    const { declarer, bid, made, slam } = hand.shelem
    const result = fill(
      made ? 'announce.shelemMade' : 'announce.shelemFailed',
      {
        name: say(NAME_OF[declarer]),
        value: formatNumber(bid, locale),
        ours: formatNumber(ofTeam(hand.points, myTeam), locale),
        theirs: formatNumber(ofTeam(hand.points, otherTeam(myTeam)), locale),
      },
      locale,
    )
    return slam ? `${say('announce.slam')} ${result}` : result
  }

  // The auction: our own turn first (focus is already in the bid grid, AC-14), the forced opening
  // said out loud, then one sentence per bid or pass and the contract when it closes (AC-41).
  {
    if (after.current === LOCAL && before.current !== LOCAL) {
      const opening = after.auction.legal_bids[0]
      if (!after.auction.may_pass && opening !== undefined) {
        return fill('announce.forced', { value: formatNumber(opening, locale) }, locale)
      }
      return say('announce.auctionTurn')
    }
    const closed = before.auction.declarer === null && after.auction.declarer !== null
    if (closed && after.auction.high !== null) {
      return fill(
        'announce.contract',
        {
          name: say(NAME_OF[after.auction.declarer ?? after.auction.high.seat]),
          value: formatNumber(after.auction.high.amount, locale),
        },
        locale,
      )
    }
    const seats = ['south', 'east', 'north', 'west'] as const
    for (let index = 0; index < seats.length; index += 1) {
      const seat = seats[index]
      const was = before.auction.bids[index]
      const now = after.auction.bids[index]
      if (seat === undefined || now === undefined) continue
      if (now !== null && now !== was) {
        return fill(
          'announce.bid',
          { name: say(NAME_OF[seat]), value: formatNumber(now, locale) },
          locale,
        )
      }
      if (after.auction.passed[index] === true && before.auction.passed[index] !== true) {
        return fill('announce.pass', { name: say(NAME_OF[seat]) }, locale)
      }
    }
  }

  // The exchange is over: the discard never named a card, and trump is still unset (AC-41).
  if (before.phase === 'discard' && after.phase === 'playing') {
    return say('announce.discardDone')
  }

  if (before.trump === null && after.trump !== null) {
    return fill('announce.trump', { suit: say(`suit.${after.trump}`) }, locale)
  }

  if (before.trick !== null && after.trick === null && after.last_trick !== null) {
    const { winner } = after.last_trick
    const team = TEAM_OF[winner] === myTeam ? say('announce.teamYou') : say('announce.teamThem')
    return fill('announce.trick', {
      seat: say(NAME_OF[winner]),
      team,
      tricks: formatNumber(ofTeam(after.tricks_won, TEAM_OF[winner]), locale),
    }, locale)
  }

  if (after.phase === 'playing' && after.current === LOCAL && before.current !== LOCAL) {
    return say('announce.yourTurn')
  }

  return null
}
