import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { fa } from '../i18n/fa'
import { formatNumber, formatScore } from '../i18n/format'

const source = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

// The i18n module reads storage and touches document at import time, before React renders.
const loadI18n = async (getItem: () => string | null, setItem: () => void = () => {}) => {
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem, setItem })
  vi.stubGlobal('document', { documentElement: { lang: '', dir: '' } })
  vi.stubGlobal('navigator', { language: 'fa-IR' })
  return import('../i18n')
}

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

describe('storage is not fatal', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('detects a locale when reading storage throws', async () => {
    const { getLocale } = await loadI18n(() => {
      throw new Error('storage denied')
    })
    expect(getLocale()).toBe('fa')
  })

  it('does not throw when writing storage throws', async () => {
    const { setLocale, getLocale } = await loadI18n(
      () => null,
      () => {
        throw new Error('storage denied')
      },
    )
    expect(() => setLocale('en')).not.toThrow()
    expect(getLocale()).toBe('en')
  })
})

describe('game dictionaries', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('merges the registered game strings into both locales', async () => {
    const { DICTS } = await loadI18n(() => null)
    expect(DICTS.en['auction.title']).toBe('Auction')
    expect(DICTS.fa['auction.title']).toBe('حراج')
    expect(Object.keys(DICTS.fa).sort()).toEqual(Object.keys(DICTS.en).sort())
  })
})

describe('numbers (AC-12)', () => {
  it('uses Persian digits in fa and Latin digits in en', () => {
    expect(formatNumber(0, 'fa')).toBe('۰')
    expect(formatNumber(7, 'fa')).toBe('۷')
    expect(formatNumber(13, 'fa')).toBe('۱۳')
    expect(formatNumber(7, 'en')).toBe('7')
  })

  it('writes a negative number with U+2212 in both locales, never an ASCII hyphen', () => {
    expect(formatNumber(-26, 'en')).toBe('\u221226')
    expect(formatNumber(-26, 'fa')).toBe('\u2212۲۶')
    expect(formatNumber(-26, 'en')).not.toContain('-')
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
