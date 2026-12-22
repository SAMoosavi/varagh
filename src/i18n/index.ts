import { REGISTRY, type GameKey } from '../games/registry'
import { en, type Dict as BaseDict, type Key as BaseKey } from './en'
import { fa } from './fa'

export type Key = BaseKey | GameKey
export type Dict = Record<Key, string>
export type Locale = 'en' | 'fa'

const STORAGE_KEY = 'varagh.locale'

// Built on first read, not at import time: the registry imports the games, whose boards import
// this module, so touching `REGISTRY` while modules are still evaluating would hit its TDZ.
let merged: Record<Locale, Dict> | null = null
const dictionaries = (): Record<Locale, Dict> => {
  if (merged !== null) return merged
  const merge = (locale: Locale, base: BaseDict): Dict => {
    const dict: Record<string, string> = {}
    Object.assign(dict, base)
    for (const entry of Object.values(REGISTRY)) Object.assign(dict, entry.i18n[locale])
    return dict as Dict
  }
  merged = { en: merge('en', en), fa: merge('fa', fa) }
  return merged
}
export const DICTS: Record<Locale, Dict> = {
  get en() {
    return dictionaries().en
  },
  get fa() {
    return dictionaries().fa
  },
}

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

export const t = (key: Key): string => dictionaries()[locale][key]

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
