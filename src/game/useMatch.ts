import { useCallback, useEffect, useRef, useState } from 'react'
import { engineRequest } from '../ipc/client'
import type {
  Action,
  CompletedTrick,
  Difficulty,
  Game,
  MatchView,
  Phase,
  Request,
} from '../ipc/types'
import { thinkDelay } from './think'

/** The one owner of a live match on the UI side: the engine holds the rules, this holds the view. */
export interface Match {
  view: MatchView | null
  /** The engine's refusal code (`EngineError`), shown as a translated message, never as a wire value. */
  error: string | null
  /** True while `start_match` is in flight, so the board can say "Dealing…" instead of "no match". */
  starting: boolean
  /** The finished trick while it is still held on the table, else null (AC-15). */
  hold: CompletedTrick | null
  /** The pause sheet is up: the bots and the hold wait until Resume (AC-52). */
  paused: boolean
  setPaused: (paused: boolean) => void
  start: (game: Game, difficulty: Difficulty) => void
  act: (action: Action) => void
}

/** How long a finished trick keeps its cards and the winner outline on the table (AC-15), arrival
 *  included: the fourth card fades in for 140 ms, so 600 ms of *legible* hold needs the extra beat. */
const HOLD_MS = 740

// A phase in which a seat is on turn and a decision is owed: Shelem's own two included, so a bot
// bids, passes and discards through the same loop it plays with (plan D7, AC-19); Bidel's exchange
// is a decision per seat too, so the three bots owe a pass there as well.
const isTurnPhase = (phase: Phase): boolean =>
  phase === 'trump_call' ||
  phase === 'playing' ||
  phase === 'auction' ||
  phase === 'discard' ||
  phase === 'passing'

const messageOf = (reason: unknown): string =>
  reason instanceof Error ? reason.message : String(reason)

/** AC-36: under reduced motion the trick clears at once instead of waiting out a static hold. */
const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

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
  const [hold, setHold] = useState<CompletedTrick | null>(null)
  const [paused, setPausedState] = useState(false)
  const generation = useRef(0)
  const holdTimer = useRef(0)
  /** `adopt` and the pause effect must not re-run on every render, so `paused`/`hold` reach them
   *  through mirrors that are always current (AC-52). */
  const pausedRef = useRef(paused)
  const holdRef = useRef(hold)

  /** AC-52: the ref flips with the tap, not with the next render, so a bot move already on its way
   *  cannot land between the pause and the effect that would have stopped it. */
  const setPaused = useCallback((next: boolean): void => {
    pausedRef.current = next
    setPausedState(next)
  }, [])
  /** Which completed trick has already had its hold. `last_trick` stays in every view until the
   *  next hand deals, so identity has to be the trick's content: re-holding on every reply would
   *  gate the bot loop for ever, one hold at a time. */
  const heldTrick = useRef<string | null>(null)

  const clearHold = useCallback((): void => {
    window.clearTimeout(holdTimer.current)
    setHold(null)
  }, [])

  /** Every view the engine hands back lands here, so the hold is decided once per engine state.
   *  `force` is for `start_match`: two matches dealt back to back both open on `seq: 0`, so only
   *  the new one's generation can tell them apart. */
  const adopt = useCallback((next: MatchView, force = false): void => {
    // Same `seq` is the same state: keeping the object stops the bot effect re-running forever.
    setView((previous) =>
      !force && previous !== null && previous.seq === next.seq ? previous : next,
    )
    // The engine clears `trick` the instant the fourth card lands and reports the trick in
    // `last_trick`, so the board would otherwise lose it before anyone saw the winner. Keep that
    // frame for the hold; the next request waits for it (the bot loop reads `hold`).
    const finished = next.trick === null ? next.last_trick : null
    const key =
      finished === null
        ? null
        : `${generation.current}:${next.hand_no}:${finished.winner}:${finished.plays.map(([seat, card]) => `${seat}${card.rank}${card.suit}`).join('')}`
    if (key === heldTrick.current) return
    heldTrick.current = key
    window.clearTimeout(holdTimer.current)
    const holding = key !== null && !prefersReducedMotion()
    setHold(holding ? finished : null)
    // A paused match starts no timer: Resume restarts it for the frame that was frozen (AC-52).
    if (holding && !pausedRef.current) {
      holdTimer.current = window.setTimeout(() => setHold(null), HOLD_MS)
    }
  }, [])

  const resync = useCallback(async (): Promise<void> => {
    try {
      const next = (await engineRequest({ type: 'view' })).view
      adopt(next)
    } catch (reason) {
      const message = messageOf(reason)
      // Only "no match" clears the board: a transport failure must not throw a live match away.
      if (message === 'no_match') {
        setView(null)
        clearHold()
      } else setError(message)
    }
  }, [adopt, clearHold])

  const submit = useCallback(
    async (request: Request): Promise<void> => {
      const mine = generation.current
      try {
        const next = await engineRequest(request)
        if (generation.current !== mine) return
        adopt(next.view)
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
    [adopt, resync],
  )

  const start = useCallback((game: Game, difficulty: Difficulty): void => {
    generation.current += 1
    const mine = generation.current
    setError(null)
    setStarting(true)
    void (async () => {
      try {
        const next = await engineRequest({ type: 'start_match', game, seed: null, difficulty })
        if (generation.current !== mine) return
        adopt(next.view, true)
      } catch (reason) {
        if (generation.current !== mine) return
        setError(messageOf(reason))
      } finally {
        if (generation.current === mine) setStarting(false)
      }
    })()
  }, [adopt])

  const act = useCallback(
    (action: Action): void => {
      if (view === null) return
      // The hold paces the bots; the player's own move is always immediate (AC-15). The hold is not
      // cleared here: a refused tap would otherwise cut the winner display short, and the engine's
      // reply clears it when the next view is adopted.
      void submit({ type: 'act', seq: view.seq, action })
    },
    [submit, view],
  )

  useEffect(() => () => window.clearTimeout(holdTimer.current), [])

  useEffect(() => {
    pausedRef.current = paused
    holdRef.current = hold
  }, [hold, paused])

  // AC-52: a paused match does not tick. The held frame stays exactly as it was, and Resume gives
  // it its beat again rather than cutting it off.
  useEffect(() => {
    if (!paused) return
    window.clearTimeout(holdTimer.current)
    return () => {
      if (holdRef.current !== null) {
        holdTimer.current = window.setTimeout(() => setHold(null), HOLD_MS)
      }
    }
  }, [paused])

  // One bot decision at a time: ask, wait the engine's `think_ms`, apply. The engine never mutates
  // on `bot_turn` (plan D5), so asking twice is safe; applying twice is what `seq` prevents.
  useEffect(() => {
    if (!active || paused || view === null || !isTurnPhase(view.phase)) return
    if (view.current === view.you) return
    // No bot move until the finished trick has had its hold on the table.
    if (hold !== null) return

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
          adopt(asked.view)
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
        // Paused mid-think: the board must not move after the pause (AC-52).
        if (pausedRef.current) return
        const next = await engineRequest({ type: 'act', seq: view.seq, action: bot.action })
        // No abort check here: the engine has applied the move, so the UI must learn it even if the
        // player left in the meantime (and a new match, guarded by `generation`, is never clobbered).
        // A pause pressed while this request was in flight is the one exception: the board stays
        // exactly as it was, and the next bot turn re-reads a view the engine has already moved on.
        if (generation.current !== mine || pausedRef.current) return
        adopt(next.view)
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
  }, [active, adopt, hold, paused, resync, view])

  return { view, error, starting, hold, paused, setPaused, start, act }
}
