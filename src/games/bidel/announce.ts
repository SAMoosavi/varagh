import { cardName } from '../../cards/cardName'
import { DICTS, type Key, type Locale } from '../../i18n'
import { formatNumber, isolateLtr } from '../../i18n/format'
import { LOCAL, NAME_OF } from '../../game/ring'
import type { View } from '../../ipc/types'
import { SEAT_ORDER } from './seats'

/** The dictionary template owns the sentence; this fills its names (as `cardName` does). */
const fill = (key: Key, params: Record<string, string>, locale: Locale): string => {
  let text = DICTS[locale][key]
  for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, value)
  return text
}

/** Bidel's four numbers with the seat each belongs to, in wire order: `You 12, Parisa 8, ...`.
 *  A seat, never a team, so nothing here can read as a team score (AC-12); each number is an LTR
 *  island so a negative score keeps its minus before the digits in a Persian sentence. */
const bidelRows = (values: readonly number[], locale: Locale): string =>
  SEAT_ORDER.map(
    (seat, index) =>
      `${DICTS[locale][NAME_OF[seat]]} ${isolateLtr(formatNumber(values[index] ?? 0, locale))}`,
  ).join(locale === 'fa' ? '، ' : ', ')

/** One Bidel sentence for a view transition, or null when nothing worth saying happened (AC-48). */
export function announcementOf(
  previous: View,
  next: View,
  locale: Locale,
): string | null {
  const before = previous.state
  const after = next.state
  if (before.game !== 'bidel' || after.game !== 'bidel') return null
  const say = (key: Key): string => DICTS[locale][key]

  if (after.phase === 'match_complete' && before.phase !== 'match_complete') {
    // Bidel ends on a seat and four totals: a team verdict with a 0 – 0 score would be a sentence
    // about another game (AC-13).
    const totals = bidelRows(after.penalties, locale)
    if (after.bidel_winner === null) return fill('announce.bidelDrawn', { totals }, locale)
    return fill(
      'announce.bidelMatchWon',
      {
        name: say(NAME_OF[after.bidel_winner]),
        value: isolateLtr(
          formatNumber(after.penalties[SEAT_ORDER.indexOf(after.bidel_winner)] ?? 0, locale),
        ),
        totals,
      },
      locale,
    )
  }

  if (after.phase === 'hand_complete' && before.phase !== 'hand_complete') {
    const hand = after.last_hand
    // Bidel's news is who took what, seat by seat, and the moon if one seat took everything
    // (AC-10, AC-11); there is no team pair and no trick count to report.
    if (hand === null) return null
    const { penalty, moon } = hand.bidel
    const totals = fill(
      'announce.bidelHand',
      { rows: bidelRows(penalty, locale), totals: bidelRows(after.penalties, locale) },
      locale,
    )
    return moon === null
      ? totals
      : `${fill(
          'summary.bidel.moon',
          { name: say(NAME_OF[moon]), value: formatNumber(26, locale) },
          locale,
        )} ${totals}`
  }

  if (before.trick !== null && after.trick === null && after.last_trick !== null) {
    const { winner, plays } = after.last_trick
    // Bidel has no teams and no per-trick penalty on the wire (plan D2): the news is the seat and
    // the card that took the trick, never a team sentence with a zero trick count (AC-16).
    const card = plays.find(([seat]) => seat === winner)?.[1]
    if (card !== undefined) {
      return fill(
        'announce.bidelTrick',
        { seat: say(NAME_OF[winner]), card: cardName(card, locale) },
        locale,
      )
    }
  }

  const turn = after.phase === 'playing' || after.phase === 'passing'
  if (turn && after.current === LOCAL && before.current !== LOCAL) {
    return say('announce.yourTurn')
  }

  return null
}
