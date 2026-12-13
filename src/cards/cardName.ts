import { DICTS, type Key, type Locale } from '../i18n'
import type { Card, Rank } from './types'

// Court ranks are named in words; numerals stay Latin in both locales (AC-12), so "10 of Hearts"
// and "10 دل" both keep a Latin 10. The template itself lives in the dictionaries.
const RANK_WORDS: Partial<Record<Rank, Key>> = {
  A: 'rank.ace',
  K: 'rank.king',
  Q: 'rank.queen',
  J: 'rank.jack',
}

/** Accessible name of a card: "Queen of Hearts" / «بی‌بی دل» (AC-47). */
export function cardName(card: Card, locale: Locale): string {
  const dict = DICTS[locale]
  const rank = RANK_WORDS[card.rank]

  return dict['card.name']
    .replace('{rank}', rank ? dict[rank] : card.rank)
    .replace('{suit}', dict[`suit.${card.suit}`])
}
