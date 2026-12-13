import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { fa } from '../i18n/fa'
import { formatNumber, formatScore } from '../i18n/format'

const source = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

// AC-11, research/card-games-rules.md: exact spellings.
const VOCABULARY = ['حاکم', 'حکم', 'کت', 'حکم‌کتی', 'دل', 'خشت', 'پیک', 'گشنیز']

describe('dictionary', () => {
  // The build-time guard is `fa: Dict = typeof en`; this is the same check at runtime, where
  // vitest would otherwise happily run a fa.ts with a key removed.
  it('has the same key set in en and fa', () => {
    expect(Object.keys(fa).sort()).toEqual(Object.keys(en).sort())
  })

  it('never ships an empty string', () => {
    for (const dict of [en, fa]) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value.trim(), key).not.toBe('')
      }
    }
  })

  it('carries the researched Persian vocabulary (AC-11)', () => {
    const corpus = Object.values(fa).join('\n')
    for (const term of VOCABULARY) expect(corpus, term).toContain(term)
  })
})

describe('numbers (AC-12)', () => {
  it('uses Persian digits in fa and Latin digits in en', () => {
    expect(formatNumber(0, 'fa')).toBe('۰')
    expect(formatNumber(7, 'fa')).toBe('۷')
    expect(formatNumber(13, 'fa')).toBe('۱۳')
    expect(formatNumber(7, 'en')).toBe('7')
  })

  it('writes the score as your team – their team in both locales', () => {
    expect(formatScore(3, 1, 'en')).toBe('3\u2009\u2013\u20091')
    expect(formatScore(3, 1, 'fa')).toBe('۳\u2009\u2013\u2009۱')
  })

  it('keeps the score a bidi island: dir=ltr on the element, isolate in CSS', () => {
    expect(source('../components/Scoreboard.tsx')).toContain('dir="ltr"')
    expect(source('../styles/components.css')).toMatch(/\.scoreboard \{[^}]*unicode-bidi: isolate/)
  })
})
