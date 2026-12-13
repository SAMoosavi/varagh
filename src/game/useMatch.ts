import { useCallback, useEffect, useRef, useState } from 'react'
import { engineRequest } from '../ipc/client'
import type { Action, Difficulty, MatchView, Phase, Request } from '../ipc/types'
import { thinkDelay } from './think'

/** The one owner of a live match on the UI side: the engine holds the rules, this holds the view. */
export interface Match {
  view: MatchView | null
  /** The engine's refusal code (`EngineError`), shown as a translated message, never as a wire value. */
  error: string | null
  /** True while `start_match` is in flight, so the board can say "Dealing…" instead of "no match". */
  starting: boolean
  start: (difficulty: Difficulty) => void
  act: (action: Action) => void
}

const isTurnPhase = (phase: Phase): boolean => phase === 'trump_call' || phase === 'playing'

const messageOf = (reason: unknown): string =>
  reason instanceof Error ? reason.message : String(reason)

/** A UI-only marker, never a wire code: the engine answered this same `seq` with no bot move. */
const DESYNC = 'engine_desync'

/**
 * Owns the match: `start`, `act`, the derived view and the bot loop.
 *
 * Every request carries the `seq` of the view it was built from (plan D2) — never an invented one —
 * so a replayed tap or a decision computed for an older view cannot be applied twice. A second
 * counter (`generation`) orders *matches*, because two `start_match` answers both claim `seq: 0`.
 *
 * `active` is false while the player is not on the board (menu, Help): the bots then wait instead
 * of playing out the hand unseen. Whatever the engine did while nobody was watching, its view wins.
 */
export function useMatch(active: boolean): Match {
  const [view, setView] = useState<MatchView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const generation = useRef(0)

  const resync = useCallback(async (): Promise<void> => {
    try {
      const next = (await engineRequest({ type: 'view' })).view
      // Same `seq` is the same state: keeping the object stops the bot effect re-running forever.
      setView((previous) => (previous !== null && previous.seq === next.seq ? previous : next))
    } catch (reason) {
      const message = messageOf(reason)
      // Only "no match" clears the board: a transport failure must not throw a live match away.
      if (message === 'no_match') setView(null)
      else setError(message)
    }
  }, [])

  const submit = useCallback(
    async (request: Request): Promise<void> => {
      const mine = generation.current
      try {
        const next = await engineRequest(request)
        if (generation.current !== mine) return
        setView(next.view)
        setError(null)
      } catch (reason) {
        if (generation.current !== mine) return
        const message = messageOf(reason)
        // A replayed tap answers `stale_seq`, which is a no-op by design (plan D2), not an error.
        if (message !== 'stale_seq') setError(message)
        // A refused move means this view is behind: re-read it so the next tap is not stale too.
        await resync()
      }
    },
    [resync],
  )

  const start = useCallback((difficulty: Difficulty): void => {
    generation.current += 1
    const mine = generation.current
    setError(null)
    setStarting(true)
    void (async () => {
      try {
        const next = await engineRequest({ type: 'start_match', seed: null, difficulty })
        if (generation.current !== mine) return
        setView(next.view)
      } catch (reason) {
        if (generation.current !== mine) return
        setError(messageOf(reason))
      } finally {
        if (generation.current === mine) setStarting(false)
      }
    })()
  }, [])

  const act = useCallback(
    (action: Action): void => {
      if (view === null) return
      void submit({ type: 'act', seq: view.seq, action })
    },
    [submit, view],
  )

  // One bot decision at a time: ask, wait the engine's `think_ms`, apply. The engine never mutates
  // on `bot_turn` (plan D5), so asking twice is safe; applying twice is what `seq` prevents.
  useEffect(() => {
    if (!active || view === null || !isTurnPhase(view.phase)) return
    if (view.current === view.you) return

    const mine = generation.current
    const abort = new AbortController()
    void (async () => {
      try {
        const asked = await engineRequest({ type: 'bot_turn' })
        if (generation.current !== mine) return
        // The engine's view always wins. A different `seq` means this effect holds a stale view
        // (an act that landed while the player was away, another board, a newly started match):
        // adopt the answer and let the effect re-run from a matching `seq`. Returning silently
        // here used to freeze the board for good, because the stale view still said "bot's turn".
        if (asked.view.seq !== view.seq) {
          setView(asked.view)
          setError(null)
          return
        }
        const bot = asked.bot
        if (bot === null) {
          // Same `seq`, no decision: a real contradiction. Surface it instead of waiting for ever.
          setError(DESYNC)
          return
        }
        await thinkDelay(bot.think_ms, abort.signal)
        // Deactivated mid-think: the player left, so this move must not be played behind them.
        if (abort.signal.aborted || generation.current !== mine) return
        const next = await engineRequest({ type: 'act', seq: view.seq, action: bot.action })
        // No abort check here: the engine has applied the move, so the UI must learn it even if the
        // player left in the meantime (and a new match, guarded by `generation`, is never clobbered).
        if (generation.current !== mine) return
        setView(next.view)
        setError(null)
      } catch (reason) {
        if (generation.current !== mine) return
        const message = messageOf(reason)
        if (message !== 'stale_seq') setError(message)
        // A refused move means this view is behind: re-read it so the loop can continue.
        await resync()
      }
    })()

    return () => abort.abort()
  }, [active, resync, view])

  return { view, error, starting, start, act }
}
