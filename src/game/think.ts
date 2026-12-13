/**
 * The bot's presentation delay (AC-30): the engine owns the number (`think_ms`), this module owns
 * the clock.
 *
 * `?think=0` in the URL skips the wait. It exists for `e2e/match.spec.ts`, which plays a whole
 * match headlessly, and is documented here as the only reason it exists — no product route sets it.
 * `prefers-reduced-motion` does not shorten the wait either: 350–1500 ms is pacing between moves,
 * not decoration, so reduced motion only affects what is drawn during it (AC-36).
 */
export function thinkDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (new URLSearchParams(window.location.search).get('think') === '0') return Promise.resolve()
  if (signal.aborted) return Promise.resolve()

  return new Promise((resolve) => {
    let timer = 0
    const finish = () => {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    timer = window.setTimeout(finish, ms)
    signal.addEventListener('abort', finish, { once: true })
  })
}
