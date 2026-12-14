import { invoke, isTauri } from '@tauri-apps/api/core'
import { useEffect } from 'react'
import type { MatchView } from '../ipc/types'

/**
 * AC-38/AC-39: one place that keeps the display on while a hand is live and lets it sleep again.
 *
 * Android uses the window's `FLAG_KEEP_SCREEN_ON` through the local `keep-awake` plugin (a window
 * flag, so no manifest permission); the browser preview uses the Screen Wake Lock API. Engage and
 * release only record the app's *desire*; one coalesced `sync()` applies it, so React StrictMode's
 * mount → cleanup → mount asks the platform for the lock exactly once, and a release is still
 * applied on unmount.
 */

/** A hand is on screen: the board is showing an auction, an exchange, a trump call, a trick or a
 *  summary it is reading (AC-35 keeps Shelem's two extra phases awake too). */
const LIVE_PHASES: ReadonlySet<MatchView['phase']> = new Set([
  'auction',
  'discard',
  'trump_call',
  'playing',
  'hand_complete',
])

export const hasLiveHand = (view: Pick<MatchView, 'phase'> | null): boolean =>
  view !== null && LIVE_PHASES.has(view.phase)

let want = false
let queued = false
let listening = false
let requesting = false
let sentinel: WakeLockSentinel | null = null
/** The last value the native plugin accepted, so a repeated engage is not another round trip. */
let nativeOn: boolean | null = null

/** `navigator.wakeLock` is absent in Firefox and older WebViews: a silent no-op, never an error. */
const browserWakeLock = (): WakeLock | undefined =>
  (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock

const syncBrowser = async (): Promise<void> => {
  const api = browserWakeLock()
  if (api === undefined) return

  // A hidden tab may hold no lock. `want` stays true, so becoming visible again re-acquires it.
  const visible = document.visibilityState === 'visible'
  if (!want || !visible) {
    const held = sentinel
    sentinel = null
    if (held !== null) await held.release().catch(() => undefined)
    return
  }

  if (sentinel !== null || requesting) return
  requesting = true
  try {
    const next = await api.request('screen')
    // The hand ended (or the tab hid) while the request was in flight: do not keep the lock.
    if (!want || document.visibilityState !== 'visible') {
      await next.release().catch(() => undefined)
      return
    }
    sentinel = next
    next.addEventListener('release', () => {
      if (sentinel === next) sentinel = null
    })
  } catch {
    // Not a user gesture, an unsupported platform or a denied request: the hand plays on.
  } finally {
    requesting = false
  }
}

const syncNative = async (): Promise<void> => {
  // Only an engage is deduped. A release is always sent: a failed engage that left the flag on has
  // no later toggle to retry it, and a release is a cheap, idempotent no-op when it is already off.
  if (want && nativeOn === true) return
  nativeOn = want
  try {
    await invoke('plugin:keep-awake|set_keep_awake', { awake: want })
  } catch {
    // A missing plugin must not stop a hand: forget the claim so the next toggle tries again.
    nativeOn = null
  }
}

const sync = async (): Promise<void> => {
  if (isTauri()) await syncNative()
  else await syncBrowser()
}

const schedule = (): void => {
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    void sync()
  })
}

const listen = (): void => {
  if (listening) return
  listening = true
  // AC-39: the browser drops a wake lock when the document hides; take ours down too and re-acquire
  // on return so the state is always the lock's, not the platform's guess.
  document.addEventListener('visibilitychange', () => {
    if (want) schedule()
  })
}

export const engage = (): void => {
  want = true
  listen()
  schedule()
}

export const release = (): void => {
  want = false
  schedule()
}

/**
 * The one call site: `live` is true while the board is showing a hand. The effect's cleanup runs on
 * unmount, on a route change and on match end, so a thrown navigation cannot leak the flag.
 */
export function useKeepAwake(live: boolean): void {
  useEffect(() => {
    if (live) engage()
    else release()
    return release
  }, [live])
}
