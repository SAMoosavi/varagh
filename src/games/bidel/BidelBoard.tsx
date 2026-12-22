import { useState, type RefObject } from 'react'
import { cardKey, SuitGlyph, type Card } from '../../cards'
import { Frame } from '../../components/Frame'
import { HandRail } from '../../components/HandRail'
import { Seats } from '../../components/Seats'
import type { SeatPosition, SeatView } from '../../components/Seat'
import { TrickArea } from '../../components/TrickArea'
import { LOCAL, NAME_OF, TEAM_OF } from '../../game/ring'
import type { Match } from '../../game/useMatch'
import { t, type Locale } from '../../i18n'
import { formatNumber, isolateLtr } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { View } from '../../ipc/types'
import type { BidelState, BoardProps, PassDirection } from '../registry'
import { PassingPanel } from './PassingPanel'
import { SEAT_ORDER } from './seats'
import { HandSummaryPanel } from './Summary'

/** Bidel's board for one seat: four per-seat scores, trick, pass and hand all come from the view.
 *  Exported for the Bidel test: the per-seat number is the one place a score could leak a team. */
export function seatsOf(state: BidelState, locale: Locale): Record<SeatPosition, SeatView> {
  const onTurn = state.phase === 'playing' || state.phase === 'passing'
  const seat = (side: SeatPosition): SeatView => {
    const penalty = state.penalties[SEAT_ORDER.indexOf(side)] ?? 0
    const turn = onTurn && state.current === side
    const marker = [
      `${t('seat.penalty')} ${isolateLtr(formatNumber(penalty, locale))}`,
      turn && side === LOCAL ? t('seat.yourTurn') : '',
    ].filter((part) => part !== '')
    return {
      side,
      name: t(NAME_OF[side]),
      tricks: penalty,
      // The turn ring is the only directional cue and it mirrors with the board (design brief).
      active: turn,
      mark: false,
      marker: marker.join(', '),
      own: TEAM_OF[side] === TEAM_OF.south,
    }
  }

  return {
    south: seat('south'),
    west: seat('west'),
    north: seat('north'),
    east: seat('east'),
  }
}

/** What Bidel adds to the shared board, decided once from the view (AC-3, AC-7, AC-8, AC-12). */
export interface BidelSurfaces {
  /** Where this hand's pass goes; null outside the exchange and on hand 4, which has none. */
  pass: PassDirection | null
  /** Hearts have been broken: the pill says it in words and a shape (AC-8). */
  heartsBroken: boolean
  /** Trick 1's ban, said in the prompt chain; false at a summary and on every later trick (AC-7). */
  ban: boolean
  /** The four seat numbers are penalty totals, not tricks: the header names the unit once (AC-12). */
  penaltyLabel: boolean
}

export function bidelSurfaces(view: View): BidelSurfaces {
  const state = view.state
  const bidel = state.game === 'bidel' ? state : null
  return {
    // The engine reports `passing` only on the hands that pass and names the direction itself; hand 4
    // opens in `playing` with `pass_direction: null` (AC-3).
    pass: bidel !== null && bidel.phase === 'passing' ? bidel.pass_direction : null,
    heartsBroken: bidel !== null && bidel.phase === 'playing' && bidel.hearts_broken,
    ban: bidel !== null && bidel.phase === 'playing' && bidel.first_trick,
    penaltyLabel: bidel !== null,
  }
}

/** Hearts broken (AC-8): the trump pill's slot, free in Bidel, with a word and the suit glyph. */
export function BidelPill() {
  return (
    <p className="trump-pill" data-testid="hearts-pill">
      <SuitGlyph suit="hearts" size={16} />
      <span>{t('bidel.heartsBroken')}</span>
    </p>
  )
}

/** Trick 1's ban (AC-7), a sentence where the board already renders its state, not a tooltip. */
export function BidelBan() {
  return (
    <p className="bidel-note" data-testid="bidel-ban">
      {t('bidel.ban')}
    </p>
  )
}

export interface BidelBoardProps {
  match: Match
  view: View
  state: BidelState
  /** AC-51: the shell focuses the pause control on Resume; the board renders it. */
  pauseRef: RefObject<HTMLButtonElement | null>
}

function BidelBoardView({ match, view, state, pauseRef }: BidelBoardProps) {
  const locale = useLocale()

  // The exchange's selection (AC-4): three cards for the pass, held here because the hand shows it
  // and the panel counts it. The hand number is the selection's owner, so a new exchange starts
  // empty without an effect resetting it. `sent` is the atomic pass: the human's three are held
  // while the other seats choose, and a second Confirm cannot go.
  const exchange = state.phase === 'passing' ? state.hand_no : null
  const [choice, setChoice] = useState<{ hand: number | null; cards: Card[]; sent: boolean }>({
    hand: null,
    cards: [],
    sent: false,
  })
  const chosen = choice.hand === exchange ? choice.cards : []
  const sent =
    choice.hand === exchange && choice.sent && (match.error === null || state.current !== LOCAL)
  const toggle = (card: Card): void =>
    setChoice((previous) => {
      if (sent) return previous
      const cards = previous.hand === exchange ? previous.cards : []
      const holds = cards.some((held) => cardKey(held) === cardKey(card))
      if (!holds && cards.length >= 3) return { hand: exchange, cards, sent: false }
      return {
        hand: exchange,
        cards: holds ? cards.filter((held) => cardKey(held) !== cardKey(card)) : [...cards, card],
        sent: false,
      }
    })

  // Bidel's own surfaces are decided from the view in one place.
  const bidel = bidelSurfaces(view)
  // AC-12: the four seat numbers are penalty totals, where 0 is best; one label teaches the unit to
  // a sighted player, the spoken seat markers already carry it.
  const penaltyLabel = bidel.penaltyLabel ? (
    <span className="header__penalty" data-testid="penalty-label">
      {t('seat.penalty')}
    </span>
  ) : null
  const summary = state.phase === 'hand_complete' ? state.last_hand : null
  // The hand ends as soon as someone reaches −100, so the others may still hold cards: they are not
  // playable and must not sit under the summary as a lone dimmed face.
  const cards = state.phase === 'hand_complete' ? [] : state.your_hand
  const pill = bidel.heartsBroken ? <BidelPill /> : null

  const passing =
    bidel.pass === null ? null : (
      <PassingPanel
        chosen={chosen}
        direction={bidel.pass}
        waiting={sent}
        onUndo={() => setChoice({ hand: exchange, cards: [], sent: false })}
        onConfirm={() => {
          const [first, second, third] = chosen
          if (first === undefined || second === undefined || third === undefined) return
          // The flag goes first: the engine's answer is a round-trip away, and a second Confirm in
          // that window would be a second send for a seat that has already chosen.
          setChoice({ hand: exchange, cards: chosen, sent: true })
          match.act({ game: 'bidel', action: { type: 'pass_cards', cards: [first, second, third] } })
          // AC-17: the exchange is over for this player; hand focus back for the play that follows.
          document.querySelector<HTMLButtonElement>('[data-testid="hand-rail"] .card-button')?.focus()
        }}
      />
    )

  // The summary waits for the hold: on a hand's last trick the finished frame is still on the
  // table, and putting the panel in the rail mid-hold would shrink the trick row and move the
  // cards the player is reading (AC-33). It appears when the trick clears.
  const handDone =
    summary === null || match.hold !== null ? null : (
      <section className="hand-panel" data-testid="hand-summary" aria-labelledby="hand-panel-title">
        <h2 className="hand-panel__title" id="hand-panel-title">
          {t('summary.title')}
        </h2>
        <HandSummaryPanel hand={summary} />
        <button
          type="button"
          className="hand-panel__action"
          data-testid="begin-next-hand"
          onClick={() => match.act({ game: 'bidel', action: { type: 'begin_next_hand' } })}
        >
          {t('summary.next')}
        </button>
      </section>
    )

  const error =
    match.error === null ? null : (
      <p className="match-error" role="alert" data-error={match.error}>
        {t('match.error')}
      </p>
    )

  // Trick 1's ban lives in the same prompt chain as every other state sentence (AC-7).
  const firstTrick = bidel.ban ? <BidelBan /> : null

  // The held trick wins over the live one: for the 740 ms hold after the fourth card the engine has already
  // cleared `trick`, so the board shows the finished frame (and the winner outline) instead.
  const shown = match.hold ?? state.trick
  const trick = shown === null ? [] : shown.plays.map(([seat, card]) => ({ seat, card }))
  const winner = match.hold === null ? null : match.hold.winner

  const seats = seatsOf(state, locale)
  const seatViews = [seats.north, seats.west, seats.east, seats.south]

  return (
    <Frame
      title={
        <span className="header__stack">
          <span className="header__line">
            {`${t(`difficulty.${view.difficulty}`)} · ${t('match.hand')} ${formatNumber(state.hand_no, locale)}`}
          </span>
          {penaltyLabel}
        </span>
      }
      inert={match.paused}
      // Bidel has no teams and leaves `scores` at zero: a 0 – 0 here would claim a score the game
      // does not have, so the header carries none and the four seat totals say it instead.
      score={null}
      back={
        <button
          type="button"
          ref={pauseRef}
          className="header__pause"
          data-testid="pause"
          onClick={() => match.setPaused(true)}
        >
          {t('match.pause')}
        </button>
      }
      seq={view.seq}
      phase={state.phase}
      game={view.state.game}
    >
      <Seats
        seats={seatViews}
        center={<TrickArea plays={trick} pill={pill} winner={winner} />}
        rail={
          <>
            {error}
            {passing ?? handDone ?? firstTrick}
            <HandRail
              hand={{
                cards,
                legal: state.legal,
                onPlay: (card: Card) =>
                  match.act({ game: 'bidel', action: { type: 'play_card', card } }),
                // Only a live trick dims an unplayable card; the exchange keeps every card legible.
                dimUnplayable: state.phase === 'playing',
                select:
                  bidel.pass === null
                    ? undefined
                    : {
                        chosen,
                        onToggle: toggle,
                        // The three stay marked while the other seats choose, but nothing can change.
                        locked: sent,
                      },
              }}
            />
          </>
        }
      />
    </Frame>
  )
}

export function BidelBoard({ match, view, pauseRef }: BoardProps) {
  return view.state.game === 'bidel' ? (
    <BidelBoardView match={match} view={view} state={view.state} pauseRef={pauseRef} />
  ) : null
}
