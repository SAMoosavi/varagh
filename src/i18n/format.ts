import type { Locale } from './index'

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const THIN_SPACE = '\u2009'
const EN_DASH = '\u2013'
const MINUS = '\u2212'

/** UI numbers take Persian digits in fa; card ranks never pass through here (AC-12). A minus is
 *  U+2212, never the ASCII hyphen, and it is written before the Persian-digit mapping. */
export function formatNumber(value: number, locale: Locale): string {
  const latin = String(value).replace('-', MINUS)
  if (locale === 'en') return latin
  return latin.replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit)
}

/** A number is an LTR island inside a spoken or RTL string: `\u2066−26\u2069` (FSI … PDI). */
export function isolateLtr(text: string): string {
  return `\u2066${text}\u2069`
}

/** Bidi-safe score pair: your team – their team, en dash with thin spaces (AC-12). */
export function formatScore(yours: number, theirs: number, locale: Locale): string {
  return `${formatNumber(yours, locale)}${THIN_SPACE}${EN_DASH}${THIN_SPACE}${formatNumber(theirs, locale)}`
}
