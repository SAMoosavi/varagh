import { REGISTRY, type GameId } from '../games/registry'
import { en as baseEn } from './en'
import { fa as baseFa } from './fa'

export type Locale = 'en' | 'fa'

// Game strings live in `src/games/<id>/i18n.ts`; the registry is the one list to merge.
type GameKey = {
  [K in GameId]: keyof (typeof REGISTRY)[K]['i18n']['en']
}[GameId]
export type Key = keyof typeof baseEn | GameKey
export type Dict = Record<Key, string>

const merge = (locale: Locale): Dict => {
  const merged: Record<string, string> = { ...(locale === 'en' ? baseEn : baseFa) }
  for (const entry of Object.values(REGISTRY)) Object.assign(merged, entry.i18n[locale])
  return merged as Dict
}

// Built on first read: the registry imports game modules that read the dictionary at call time,
// and a lazy merge keeps that import cycle out of module evaluation.
let mergedEn: Dict | null = null
let mergedFa: Dict | null = null
export const DICTS: Record<Locale, Dict> = {
  get en() {
    return (mergedEn ??= merge('en'))
  },
  get fa() {
    return (mergedFa ??= merge('fa'))
  },
}

const STORAGE_KEY = 'varagh.locale'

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
