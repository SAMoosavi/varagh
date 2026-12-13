import { useSyncExternalStore } from 'react'
import { getLocale, subscribe, type Locale } from './index'

/**
 * Re-renders the calling component when the language switches. The stored locale is also the server
 * snapshot, so a component can be rendered without a DOM (the card-button test does exactly that).
 */
export const useLocale = (): Locale => useSyncExternalStore(subscribe, getLocale, getLocale)
