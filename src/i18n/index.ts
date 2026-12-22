import { en, fa, type Dict, type Key } from './dict'

export type { Dict, Key }
export type Locale = 'en' | 'fa'

const STORAGE_KEY = 'varagh.locale'
export const DICTS: Record<Locale, Dict> = { en, fa }

// Endonyms, shown in their own language in both locales (design brief, Menu): the menu and the
// pause sheet share one list, so a mid-match switch offers exactly what the menu does (AC-50).
export const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'fa', label: 'فارسی' },
] as const

// Storage throws in a WebView or browser profile where it is denied/unavailable, and this module
// runs before React renders — so a failed read must fall through to the navigator language and a
// failed write must only cost persistence, never the app.
const readStored = (): string | null => {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

const writeStored = (next: Locale): void => {
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Choice is not persisted; the in-memory locale still applies.
  }
}

const detectLocale = (): Locale => {
  const stored = readStored()
  if (stored === 'en' || stored === 'fa') return stored
  return navigator.language.toLowerCase().startsWith('fa') ? 'fa' : 'en'
}

let locale: Locale = detectLocale()
const listeners = new Set<() => void>()

const applyDocument = (): void => {
  // Node unit tests import this module through the registry without a DOM (contract test).
  if (typeof document === 'undefined') return
  document.documentElement.lang = locale
  document.documentElement.dir = locale === 'fa' ? 'rtl' : 'ltr'
}

// This module is the only writer of lang/dir. It runs at import time — before React renders —
// so the first paint already has the right direction and there is no flash (AC-7).
applyDocument()

export const getLocale = (): Locale => locale

export const t = (key: Key): string => DICTS[locale][key]

export const setLocale = (next: Locale): void => {
  if (next === locale) return
  locale = next
  writeStored(next)
  applyDocument()
  for (const listener of listeners) listener()
}

export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
