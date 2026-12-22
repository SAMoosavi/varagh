import { useState } from 'react'
import { cardName } from '../../cards/cardName'
import { DICTS, type Key, type Locale } from '../../i18n'
import { formatNumber, isolateLtr } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import { NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import { SEATS, type MatchView } from '../../ipc/types'
import { REGISTRY } from '../registry'

/** The dictionary template owns the sentence; this fills its one or two names (as `cardName` does).
 *  The locale is explicit because a sentence must be spoken in the language the player chose, not in
 *  whatever `t()` happens to hold at the moment of a switch. */
const fill = (key: Key, params: Record<string, string>, locale: Locale): string => {
  let text = DICTS[locale][key]
  for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, value)
  return text
}

/** Bidel's four numbers with the seat each belongs to, in wire order: `You 12, Parisa 8, ...`.
 *  A seat, never a team, so nothing here can read as a team score (AC-12); each number is an LTR
 *  island so a negative score keeps its minus before the digits in a Persian sentence. */
const bidelRows = (values: readonly number[], locale: Locale): string =>
  SEATS.map(
    (seat, index) =>
      `${DICTS[locale][NAME_OF[seat]]} ${isolateLtr(formatNumber(values[index] ?? 0, locale))}`,
  ).join(locale === 'fa' ? '، ' : ', ')

/** One sentence for a view transition, or null when nothing worth saying happened (AC-48). */
export function announcementOf(
  previous: MatchView,
  next: MatchView,
  locale: Locale,
): string | null {
  const myTeam = TEAM_OF[next.you]
  const say = (key: Key): string => DICTS[locale][key]

  if (next.phase === 'match_complete' && previous.phase !== 'match_complete') {
    // Bidel ends on a seat and four totals: a team verdict with a 0 – 0 score would be a sentence
    // about another game (AC-13).
    if (next.game === 'bidel') {
      const totals = bidelRows(next.penalties, locale)
      if (next.bidel_winner === null) return fill('announce.bidelDrawn', { totals }, locale)
      return fill(
        'announce.bidelMatchWon',
        {
          name: say(NAME_OF[next.bidel_winner]),
          value: isolateLtr(
            formatNumber(next.penalties[SEATS.indexOf(next.bidel_winner)] ?? 0, locale),
          ),
          totals,
        },
        locale,
      )
    }
    const won = next.winner === myTeam
    return fill(won ? 'announce.matchWon' : 'announce.matchLost', {
      ours: formatNumber(ofTeam(next.scores, myTeam), locale),
      theirs: formatNumber(ofTeam(next.scores, otherTeam(myTeam)), locale),
    }, locale)
  }

  if (next.phase === 'hand_complete' && previous.phase !== 'hand_complete') {
    const hand = next.last_hand
    if (hand === null) return null
    // Bidel's news is who took what, seat by seat, and the moon if one seat took everything
    // (AC-10, AC-11); there is no team pair and no trick count to report.
    if (hand.bidel !== null) {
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
    // Shelem's hand is a contract, so its result is the news: made, failed, and a slam if it was
    // one (AC-41). No card is ever named.
    if (hand.shelem !== null) {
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
    // Hokm's plain hand result moved to `src/games/hokm/announce.ts` (T6b).
    return null
  }

  // The auction: our own turn first (focus is already in the bid grid, AC-14), the forced opening
  // said out loud, then one sentence per bid or pass and the contract when it closes (AC-41).
  if (next.auction !== null && previous.auction !== null) {
    if (next.current === next.you && previous.current !== next.you) {
      const opening = next.auction.legal_bids[0]
      if (!next.auction.may_pass && opening !== undefined) {
        return fill('announce.forced', { value: formatNumber(opening, locale) }, locale)
      }
      return say('announce.auctionTurn')
    }
    const closed = previous.auction.declarer === null && next.auction.declarer !== null
    if (closed && next.auction.high !== null) {
      return fill(
        'announce.contract',
        {
          name: say(NAME_OF[next.auction.declarer ?? next.auction.high.seat]),
          value: formatNumber(next.auction.high.amount, locale),
        },
        locale,
      )
    }
    for (let index = 0; index < SEATS.length; index += 1) {
      const seat = SEATS[index]
      const was = previous.auction.bids[index]
      const now = next.auction.bids[index]
      if (seat === undefined || now === undefined) continue
      if (now !== null && now !== was) {
        return fill(
          'announce.bid',
          { name: say(NAME_OF[seat]), value: formatNumber(now, locale) },
          locale,
        )
      }
      if (next.auction.passed[index] === true && previous.auction.passed[index] !== true) {
        return fill('announce.pass', { name: say(NAME_OF[seat]) }, locale)
      }
    }
  }

  // The exchange is over: the discard never named a card, and trump is still unset (AC-41).
  if (previous.phase === 'discard' && next.phase === 'playing') {
    return say('announce.discardDone')
  }

  if (previous.trump === null && next.trump !== null) {
    return fill('announce.trump', { suit: say(`suit.${next.trump}`) }, locale)
  }

  if (previous.trick !== null && next.trick === null && next.last_trick !== null) {
    const { winner, plays } = next.last_trick
    // Bidel has no teams and no per-trick penalty on the wire (plan D2): the news is the seat and
    // the card that took the trick, never a team sentence with a zero trick count (AC-16).
    if (next.game === 'bidel') {
      const card = plays.find(([seat]) => seat === winner)?.[1]
      if (card !== undefined) {
        return fill(
          'announce.bidelTrick',
          { seat: say(NAME_OF[winner]), card: cardName(card, locale) },
          locale,
        )
      }
    }
    const team = TEAM_OF[winner] === myTeam ? say('announce.teamYou') : say('announce.teamThem')
    return fill('announce.trick', {
      seat: say(NAME_OF[winner]),
      team,
      tricks: formatNumber(ofTeam(next.tricks_won, TEAM_OF[winner]), locale),
    }, locale)
  }

  const turn = next.phase === 'trump_call' || next.phase === 'playing'
  if (turn && next.current === next.you && previous.current !== next.you) {
    return say('announce.yourTurn')
  }

  return null
}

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
/** A game's own announcer when it has a registry entry (T6b), never the legacy one as fallback: a
 *  registered game owns all its announcements, including saying nothing. */
const announce = (before: MatchView, after: MatchView, locale: Locale): string | null => {
  const entry = REGISTRY[after.game]
  return entry === undefined ? announcementOf(before, after, locale) : entry.announce(before, after, locale)
}

export function useAnnouncement(view: MatchView | null): string {
  const locale = useLocale()
  const [last, setLast] = useState<Transition | null>(null)
  const [seen, setSeen] = useState<MatchView | null>(null)

  const text = last === null ? '' : (announce(last.before, last.after, locale) ?? '')

  if (view !== seen) {
    setSeen(view)
    // A new match after a finished one is a fresh board, not a transition to narrate. Hand 1 with
    // no action taken yet says that in both games, without naming either game's opening phase.
    if (view !== null && seen !== null) {
      if (view.hand_no === 1 && view.seq === 0) setLast(null)
      else if (announce(seen, view, locale) !== null) setLast({ before: seen, after: view })
    }
  }

  return text
}
