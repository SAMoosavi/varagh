import { useCallback, useEffect, useState } from 'react'
import { engineRequest } from '../ipc/client'
import type { Action, Difficulty, MatchView, Phase, Request } from '../ipc/types'
import { thinkDelay } from './think'

/** The one owner of a live match on the UI side: the engine holds the rules, this holds the view. */
export interface Match {
  view: MatchView | null
  /** The engine's refusal code (`EngineError`), shown as a translated message, never as a wire value. */
  error: string | null
  start: (difficulty: Difficulty) => void
  act: (action: Action) => void
}

const isTurnPhase = (phase: Phase): boolean => phase === 'trump_call' || phase === 'playing'

const messageOf = (reason: unknown): string =>
  reason instanceof Error ? reason.message : String(reason)

/**
 * Owns the match: `start`, `act`, the derived view and the bot loop.
 *
 * Every request carries the `seq` of the view it was built from (plan D2) — never an invented one —
 * so a replayed tap or a decision computed for an older view cannot be applied twice. `active` is
 * false while the player is not on the board (menu, Help): the bots then wait instead of playing
 * out the hand unseen.
 */
export function useMatch(active: boolean): Match {
  const [view, setView] = useState<MatchView | null>(null)
  const [error, setError] = useState<string | null>(null)

  const resync = useCallback(async (): Promise<void> => {
    try {
      const next = (await engineRequest({ type: 'view' })).view
      // Same `seq` is the same state: keeping the object stops the bot effect re-running forever.
      setView((previous) => (previous !== null && previous.seq === next.seq ? previous : next))
    } catch {
      // The engine has no match any more: the screen offers the way back to the menu.
      setView(null)
    }
  }, [])

  const submit = useCallback(
    async (request: Request): Promise<void> => {
      try {
        const next = await engineRequest(request)
        setView(next.view)
        setError(null)
      } catch (reason) {
        const message = messageOf(reason)
        // A replayed tap answers `stale_seq`, which is a no-op by design (plan D2), not an error.
        if (message !== 'stale_seq') setError(message)
        // Otherwise the local view is behind the engine: re-read it so the next tap is not stale too.
        await resync()
      }
    },
    [resync],
  )

  const start = useCallback(
    (difficulty: Difficulty): void => {
      setError(null)
      void submit({ type: 'start_match', seed: null, difficulty })
    },
    [submit],
  )

  const act = useCallback(
    (action: Action): void => {
      if (view === null) return
      void submit({ type: 'act', seq: view.seq, action })
    },
    [submit, view],
  )

  // One bot decision at a time: ask, wait the engine's `think_ms`, apply. The engine never mutates
  // on `bot_turn` (plan D5), so asking twice is safe; applying twice is what `seq` and the abort
  // guard below prevent.
  useEffect(() => {
    if (!active || view === null || !isTurnPhase(view.phase)) return
    if (view.current === view.you) return

    const abort = new AbortController()
    void (async () => {
      try {
        const asked = await engineRequest({ type: 'bot_turn' })
        const bot = asked.bot
        if (abort.signal.aborted || bot === null || asked.view.seq !== view.seq) return
        await thinkDelay(bot.think_ms, abort.signal)
        if (abort.signal.aborted) return
        const next = await engineRequest({ type: 'act', seq: view.seq, action: bot.action })
        if (abort.signal.aborted) return
        setView(next.view)
        setError(null)
      } catch (reason) {
        if (abort.signal.aborted) return
        if (messageOf(reason) !== 'stale_seq') setError(messageOf(reason))
        // A refused move means this view is behind: re-read it so the loop can continue.
        await resync()
      }
    })()

    return () => abort.abort()
  }, [active, resync, view])

  return { view, error, start, act }
}
