import { en, type Dict, type Key } from './en'
import { fa } from './fa'

export type { Dict, Key }
export type Locale = 'en' | 'fa'

const STORAGE_KEY = 'varagh.locale'
export const DICTS: Record<Locale, Dict> = { en, fa }

const detectLocale = (): Locale => {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === 'en' || stored === 'fa') return stored
  return navigator.language.toLowerCase().startsWith('fa') ? 'fa' : 'en'
}

let locale: Locale = detectLocale()
const listeners = new Set<() => void>()

const applyDocument = (): void => {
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
  localStorage.setItem(STORAGE_KEY, next)
  applyDocument()
  for (const listener of listeners) listener()
}

export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
