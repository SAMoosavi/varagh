import type { Card } from '../../cards'
import { cardName } from '../../cards/cardName'
import { DICTS, type Key, type Locale } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import type { View } from '../../ipc/types'
import type { LastAction } from '../registry'

/** The dictionary template owns the sentence; this fills its names (as `cardName` does). */
const fill = (key: Key, params: Record<string, string>, locale: Locale): string => {
  let text = DICTS[locale][key]
  for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, value)
  return text
}

/** Pasur's two seats are the local player and the opponent (AC-12, AC-13). */
export const seatName = (seat: number, locale: Locale): string =>
  DICTS[locale][seat === 0 ? 'seat.you' : 'pasur.opponent']

const cardList = (cards: readonly Card[], locale: Locale): string =>
  cards.map((card) => cardName(card, locale)).join(locale === 'fa' ? '، ' : ', ')

/** The final card's sweep and/or no-sur sentence, when the engine named them. */
const finalConsequences = (action: LastAction | null, locale: Locale): string[] => {
  if (action === null) return []
  const lines: string[] = []
  const name = seatName(action.seat, locale)
  const card = cardName(action.card, locale)
  if (action.no_sur === 'jack') {
    lines.push(fill('announce.pasurNoSurJack', { name, card }, locale))
  }
  if (action.no_sur === 'last') {
    lines.push(fill('announce.pasurNoSurLast', { name, card }, locale))
  }
  if (action.sweep.length > 0 && action.sweeper !== null) {
    lines.push(
      fill(
        'announce.pasurSweep',
        {
          name: seatName(action.sweeper, locale),
          count: formatNumber(action.sweep.length, locale),
        },
        locale,
      ),
    )
  }
  return lines
}

/** One Pasur sentence for a view transition, or null when nothing worth saying happened (AC-48). */
export function announcementOf(previous: View, next: View, locale: Locale): string | null {
  const before = previous.state
  const after = next.state
  if (before.game !== 'pasur' || after.game !== 'pasur') return null
  const say = (key: Key): string => DICTS[locale][key]
  const action = after.last_action

  if (after.phase === 'match_complete' && before.phase !== 'match_complete') {
    const ours = formatNumber(after.scores[0], locale)
    const theirs = formatNumber(after.scores[1], locale)
    const result =
      after.winner === 0
        ? fill('announce.pasurMatchWon', { ours, theirs }, locale)
        : after.winner === 1
          ? fill('announce.pasurMatchLost', { theirs, ours }, locale)
          : null
    if (result === null) return null
    return [result, ...finalConsequences(action, locale)].join(' ')
  }

  if (after.phase === 'deal_complete' && before.phase !== 'deal_complete') {
    const deal = after.last_deal
    if (deal === null) return null
    const sentence = fill(
      'announce.pasurDeal',
      {
        ours: formatNumber(deal.scores[0].total, locale),
        theirs: formatNumber(deal.scores[1].total, locale),
        ourTotal: formatNumber(after.scores[0], locale),
        theirTotal: formatNumber(after.scores[1], locale),
      },
      locale,
    )
    return [sentence, ...finalConsequences(action, locale)].join(' ')
  }

  let sentence: string | null = null
  if (action !== null && next.seq > previous.seq) {
    const who = seatName(action.seat, locale)
    const card = cardName(action.card, locale)
    if (action.sur) sentence = fill('announce.pasurSur', { name: who, card }, locale)
    else if (action.no_sur === 'jack') {
      sentence = fill('announce.pasurNoSurJack', { name: who, card }, locale)
    } else if (action.no_sur === 'last') {
      sentence = fill('announce.pasurNoSurLast', { name: who, card }, locale)
    } else if (action.sweep.length > 0 && action.sweeper !== null) {
      sentence = fill(
        'announce.pasurSweep',
        {
          name: seatName(action.sweeper, locale),
          count: formatNumber(action.sweep.length, locale),
        },
        locale,
      )
    } else if (action.dealt) sentence = say('announce.pasurDealt')
    else if (action.take.length > 0) {
      sentence = fill(
        'announce.pasurTake',
        { name: who, card, taken: cardList(action.take, locale) },
        locale,
      )
    }
  }

  if (
    after.phase === 'playing' &&
    after.current === 0 &&
    (before.current !== 0 || (action !== null && next.seq > previous.seq && action.dealt))
  ) {
    const turn = say('announce.yourTurn')
    if (sentence === null) return turn
    return sentence.includes(turn) ? sentence : `${sentence} ${turn}`
  }

  return sentence
}
