import { useSyncExternalStore } from 'react'
import { getLocale, subscribe, type Locale } from './index'

/** Re-renders the calling component when the language switches. */
export const useLocale = (): Locale => useSyncExternalStore(subscribe, getLocale)
