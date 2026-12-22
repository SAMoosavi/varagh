import { cardName } from '../../cards/cardName'
import { DICTS, type Key, type Locale } from '../../i18n'
import { formatNumber, isolateLtr } from '../../i18n/format'
import { NAME_OF } from '../../game/ring'
import type { MatchView } from '../../ipc/types'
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
  previous: MatchView,
  next: MatchView,
  locale: Locale,
): string | null {
  const say = (key: Key): string => DICTS[locale][key]

  if (next.phase === 'match_complete' && previous.phase !== 'match_complete') {
    // Bidel ends on a seat and four totals: a team verdict with a 0 – 0 score would be a sentence
    // about another game (AC-13).
    const totals = bidelRows(next.penalties, locale)
    if (next.bidel_winner === null) return fill('announce.bidelDrawn', { totals }, locale)
    return fill(
      'announce.bidelMatchWon',
      {
        name: say(NAME_OF[next.bidel_winner]),
        value: isolateLtr(
          formatNumber(next.penalties[SEAT_ORDER.indexOf(next.bidel_winner)] ?? 0, locale),
        ),
        totals,
      },
      locale,
    )
  }

  if (next.phase === 'hand_complete' && previous.phase !== 'hand_complete') {
    const hand = next.last_hand
    // Bidel's news is who took what, seat by seat, and the moon if one seat took everything
    // (AC-10, AC-11); there is no team pair and no trick count to report.
    if (hand === null || hand.bidel === null) return null
    const { penalty, moon } = hand.bidel
    const totals = fill(
      'announce.bidelHand',
      { rows: bidelRows(penalty, locale), totals: bidelRows(next.penalties, locale) },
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

  if (previous.trick !== null && next.trick === null && next.last_trick !== null) {
    const { winner, plays } = next.last_trick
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

  const turn = next.phase === 'trump_call' || next.phase === 'playing'
  if (turn && next.current === next.you && previous.current !== next.you) {
    return say('announce.yourTurn')
  }

  return null
}
