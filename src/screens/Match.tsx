import { useEffect, useRef, useState } from 'react'
import { cardKey, SuitGlyph, SUITS, type Card } from '../cards'
import { AuctionPanel } from '../components/AuctionPanel'
import { DiscardPanel } from '../components/DiscardPanel'
import { HandSummaryPanel } from '../components/HandSummaryPanel'
import { PauseSheet } from '../components/PauseSheet'
import { PassingPanel } from '../components/PassingPanel'
import type { SeatInfo, SeatPosition } from '../components/Seat'
import { Table } from '../components/Table'
import { useAnnouncement } from '../game/announce'
import { NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../game/seats'
import type { Match } from '../game/useMatch'
import { t, type Locale } from '../i18n'
import { formatNumber, formatScore, isolateLtr } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'
import { SEATS, type MatchView, type PassDirection } from '../ipc/types'
import { MatchEnd } from './MatchEnd'

export interface MatchProps {
  match: Match
  onMenu: () => void
  onHelp: () => void
}

/** The board for one seat: seats, trick, score, trump and hand all come from the view (plan D2).
 *  Exported for the Bidel test: the per-seat number is the one place a score could leak a team. */
export function seatsOf(view: MatchView, locale: Locale): Record<SeatPosition, SeatInfo> {
  const onTurn =
    view.phase === 'trump_call' ||
    view.phase === 'playing' ||
    view.phase === 'auction' ||
    view.phase === 'discard' ||
    // Bidel's exchange owes a choice per seat, so the ring shows whose pass is outstanding (AC-3).
    view.phase === 'passing'
  // Bidel scores four seats for themselves (AC-12): each seat's number is its cumulative score,
  // counting down from 0. `marker` says what the number means in words and isolates it, so a spoken
  // negative score keeps its minus before the digits.
  const bidel = view.game === 'bidel'
  const seat = (position: SeatPosition): SeatInfo => {
    const penalty = view.penalties[SEATS.indexOf(position)] ?? 0
    const turn = onTurn && view.current === position
    const marker = [
      bidel ? `${t('seat.penalty')} ${isolateLtr(formatNumber(penalty, locale))}` : '',
      turn && position === view.you ? t('seat.yourTurn') : '',
    ].filter((part) => part !== '')
    return {
      name: t(NAME_OF[position]),
      team: TEAM_OF[position],
      tricks: bidel ? penalty : ofTeam(view.tricks_won, TEAM_OF[position]),
      // The turn ring is the only directional cue and it mirrors with the board (design brief).
      active: turn,
      hakem: view.hakem === position,
      marker: marker.join(', '),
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

export function bidelSurfaces(view: MatchView): BidelSurfaces {
  const bidel = view.game === 'bidel'
  return {
    // The engine reports `passing` only on the hands that pass and names the direction itself; hand 4
    // opens in `playing` with `pass_direction: null` (AC-3).
    pass: bidel && view.phase === 'passing' ? view.pass_direction : null,
    heartsBroken: bidel && view.phase === 'playing' && view.hearts_broken,
    ban: bidel && view.phase === 'playing' && view.first_trick,
    penaltyLabel: bidel,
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

export function Match({ match, onMenu, onHelp }: MatchProps) {
  const locale = useLocale()
  const view = match.view
  // The pause lasts exactly as long as the board does: leaving (menu, Help) drops it (AC-52).
  const { setPaused } = match
  useEffect(() => () => setPaused(false), [setPaused])
  // AC-51: Resume gives focus back to the control that opened the sheet, once the board is no longer
  // inert — a focus call on an inert element is dropped, so this cannot live in the sheet's cleanup.
  const pauseButton = useRef<HTMLButtonElement>(null)
  const wasPaused = useRef(false)
  useEffect(() => {
    if (wasPaused.current && !match.paused) pauseButton.current?.focus()
    wasPaused.current = match.paused
  }, [match.paused])
  // AC-48: one sentence per transition, rendered in the single polite status region below. The hook
  // runs before the early returns so the final result is announced on the MatchEnd surface too.
  const announcement = useAnnouncement(view)

  // The exchange's selection (AC-4, AC-16): four of sixteen for the widow, three for Bidel's pass,
  // held here because the hand shows it and the panel counts it. The hand number is the selection's
  // owner, so a new exchange starts empty without an effect resetting it. `sent` is Bidel's atomic
  // pass: the human's three are held while the other seats choose, and a second Confirm cannot go.
  const exchange =
    view !== null && (view.phase === 'discard' || view.phase === 'passing') ? view.hand_no : null
  const [choice, setChoice] = useState<{ hand: number | null; cards: Card[]; sent: boolean }>({
    hand: null,
    cards: [],
    sent: false,
  })
  const chosen = choice.hand === exchange ? choice.cards : []

  // AC-40: the auction panel takes focus in on every turn, so it has to hand it on when it closes.
  // Entering the exchange otherwise leaves focus on <body>, and a keyboard player has to Tab the
  // whole board to reach the sixteen cards. Placed above the early returns, like every hook.
  const phase = view?.phase ?? null
  const current = view?.current ?? null
  const focusedPhase = useRef<typeof phase>(phase)
  useEffect(() => {
    const previous = focusedPhase.current
    focusedPhase.current = phase
    if (previous === 'discard' || phase !== 'discard' || current !== view?.you) return
    document.querySelector<HTMLButtonElement>('[data-testid="hand-rail"] .card-button')?.focus()
  }, [phase, current, view])

  // Between Play and the first view there is no match *yet*: a quiet wait, not the dead end.
  if (view === null && match.starting) {
    return (
      <main className="match-empty" data-testid="match-dealing" aria-busy="true">
        <p className="match-empty__text">{t('match.dealing')}</p>
      </main>
    )
  }

  if (view === null) {
    return (
      <main className="match-empty" data-testid="match-empty">
        <p className="match-empty__text">
          {match.error === null ? t('match.noMatch') : t('match.error')}
        </p>
        <button type="button" className="menu__primary" onClick={onMenu}>
          {t('menu.back')}
        </button>
      </main>
    )
  }

  if (view.phase === 'match_complete') {
    return (
      <MatchEnd
        view={view}
        announcement={announcement}
        onReplay={() => match.start(view.game, view.difficulty)}
        onMenu={onMenu}
      />
    )
  }

  const myTeam = TEAM_OF[view.you]
  // Bidel's own surfaces are decided from the view in one place; the shared board below branches
  // on `game === 'bidel'` and nothing Hokm or Shelem renders changes (plan D7).
  const bidel = bidelSurfaces(view)
  // AC-12: the four seat numbers are penalty totals, where 0 is best; one label teaches the unit to
  // a sighted player, the spoken seat markers already carry it.
  const penaltyLabel = bidel.penaltyLabel ? (
    <span className="header__penalty" data-testid="penalty-label">
      {t('seat.penalty')}
    </span>
  ) : null
  // AC-24: the contract is on the header for the whole hand — declarer, bid and both teams' running
  // tricks — beside the match score, never instead of it.
  const contractAuction = view.auction
  const declarer = contractAuction?.declarer ?? null
  const contract =
    view.game !== 'shelem' || declarer === null || contractAuction?.high == null ? null : (
      <span className="header__contract" data-testid="contract-line">
        <span>{t(NAME_OF[declarer])}</span>
        <span>
          {t('summary.shelem.bid')}{' '}
          <span dir="ltr">{formatNumber(contractAuction.high.amount, locale)}</span>
        </span>
        <span>
          {t('summary.tricks')}{' '}
          <span dir="ltr">
            {formatScore(
              ofTeam(view.tricks_won, myTeam),
              ofTeam(view.tricks_won, otherTeam(myTeam)),
              locale,
            )}
          </span>
        </span>
      </span>
    )
  const summary = view.phase === 'hand_complete' ? view.last_hand : null
  // The hand ends as soon as one team takes seven tricks, so the loser may still hold cards: they
  // are not playable and must not sit under the summary as a lone dimmed face.
  const cards = view.phase === 'hand_complete' ? [] : view.your_hand

  // No pill under the hand summary. Hokm has none before its call; Shelem says out loud that trump
  // is not set until the declarer leads (AC-18), with a shape as well as the words.
  const trump =
    view.phase === 'hand_complete' ? null : view.trump !== null ? (
      <p className="trump-pill" data-testid="trump-pill">
        <SuitGlyph suit={view.trump} size={16} />
        <span>{t(`suit.${view.trump}`)}</span>
      </p>
    ) : view.game === 'shelem' ? (
      <p className="trump-pill trump-pill--unset" data-testid="trump-pill">
        <span className="trump-pill__shape" aria-hidden="true" />
        <span>{t('trump.unset')}</span>
      </p>
    ) : null

  const auction =
    view.phase === 'auction' ? (
      <AuctionPanel
        view={view}
        onBid={(amount) => match.act({ type: 'bid', amount })}
        onPass={() => match.act({ type: 'pass' })}
      />
    ) : null

  const discarding = view.phase === 'discard' && view.current === view.you
  // A refused pass must not leave the exchange waiting with no way back: an error while the turn is
  // still ours reopens it, and the chosen three stay put. The flag itself is local, not wire state,
  // because the engine's "current has moved" answer is a round-trip away.
  const sent =
    choice.hand === exchange && choice.sent && (match.error === null || view.current !== view.you)
  // `limit` is the only number each exchange may express: Bidel sends a fixed three, the widow
  // takes as many as the player likes before confirming exactly four. A sent pass is frozen.
  const toggle = (card: Card, limit = Number.POSITIVE_INFINITY): void =>
    setChoice((previous) => {
      if (sent) return previous
      const cards = previous.hand === exchange ? previous.cards : []
      const holds = cards.some((held) => cardKey(held) === cardKey(card))
      if (!holds && cards.length >= limit) return { hand: exchange, cards, sent: false }
      return {
        hand: exchange,
        cards: holds ? cards.filter((held) => cardKey(held) !== cardKey(card)) : [...cards, card],
        sent: false,
      }
    })
  const discard =
    discarding ? (
      <DiscardPanel
        chosen={chosen}
        onUndo={() => setChoice({ hand: exchange, cards: [], sent: false })}
        onConfirm={() => {
          const [first, second, third, fourth] = chosen
          if (first === undefined || second === undefined || third === undefined || fourth === undefined) {
            return
          }
          match.act({ type: 'discard', cards: [first, second, third, fourth] })
        }}
      />
    ) : null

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
          match.act({ type: 'pass_cards', cards: [first, second, third] })
          // AC-17: the exchange is over for this player; hand focus back for the play that follows.
          document.querySelector<HTMLButtonElement>('[data-testid="hand-rail"] .card-button')?.focus()
        }}
      />
    )

  const trumpChooser =
    view.phase === 'trump_call' && view.current === view.you ? (
      <section className="trump-choose" data-testid="trump-choose" aria-labelledby="trump-title">
        <h2 className="trump-choose__title" id="trump-title">
          {t('trump.title')}
        </h2>
        <div className="trump-choose__grid" role="group" aria-labelledby="trump-title">
          {SUITS.map((suit) => (
            <button
              key={suit}
              type="button"
              className="trump-choose__option"
              onClick={() => match.act({ type: 'call_trump', suit })}
            >
              <SuitGlyph suit={suit} size={18} />
              <span>{t(`suit.${suit}`)}</span>
            </button>
          ))}
        </div>
      </section>
    ) : null

  // The summary waits for the hold: on a hand's last trick the finished frame is still on the
  // table, and putting the panel in the rail mid-hold would shrink the trick row and move the
  // cards the player is reading (AC-33). It appears when the trick clears.
  const handDone =
    summary === null || match.hold !== null ? null : (
      <section className="hand-panel" data-testid="hand-summary" aria-labelledby="hand-panel-title">
        <h2 className="hand-panel__title" id="hand-panel-title">
          {t('summary.title')}
        </h2>
        <HandSummaryPanel hand={summary} myTeam={myTeam} />
        {summary.next_hakem === null ? null : (
          <p className="hand-panel__next">
            {t('summary.nextHakem')}: {t(NAME_OF[summary.next_hakem])}
          </p>
        )}
        <button
          type="button"
          className="hand-panel__action"
          data-testid="begin-next-hand"
          onClick={() => match.act({ type: 'begin_next_hand' })}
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
  const shown = match.hold ?? view.trick
  const trick = shown === null ? [] : shown.plays.map(([seat, card]) => ({ seat, card }))
  const winner = match.hold === null ? null : match.hold.winner

  return (
    <>
      {/* AC-48: one polite status region for the whole board; errors use the alert above instead. */}
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
      <Table
        title={
          <span className="header__stack">
            <span className="header__line">
              {`${t(`difficulty.${view.difficulty}`)} · ${t('match.hand')} ${formatNumber(view.hand_no, locale)}`}
            </span>
            {penaltyLabel}
            {contract}
          </span>
        }
        inert={match.paused}
        seats={seatsOf(view, locale)}
        score={
          // Bidel has no teams and leaves `scores` at zero: a 0 – 0 here would claim a score the game
          // does not have, so the header carries none and the four seat totals say it instead.
          view.game === 'bidel'
            ? null
            : {
                yourTeam: ofTeam(view.scores, myTeam),
                theirTeam: ofTeam(view.scores, otherTeam(myTeam)),
              }
        }
        back={
          <button
            type="button"
            ref={pauseButton}
            className="header__pause"
            data-testid="pause"
            onClick={() => match.setPaused(true)}
          >
            {t('match.pause')}
          </button>
        }
        pill={view.game === 'bidel' ? (bidel.heartsBroken ? <BidelPill /> : null) : trump}
        trick={trick}
        winner={winner}
        prompt={
          <>
            {error}
            {auction ?? discard ?? passing ?? trumpChooser ?? handDone ?? firstTrick}
          </>
        }
        seq={view.seq}
        phase={view.phase}
        game={view.game}
        hand={{
          cards,
          legal: view.legal,
          onPlay: (card: Card) => match.act({ type: 'play_card', card }),
          // Only a live trick dims an unplayable card; the trump call must stay fully legible.
          dimUnplayable: view.phase === 'playing',
          select: discarding
            ? { chosen, onToggle: toggle }
            : bidel.pass === null
              ? undefined
              : {
                  chosen,
                  onToggle: (card: Card) => toggle(card, 3),
                  // The three stay marked while the other seats choose, but nothing can change.
                  locked: sent,
                },
        }}
      />

      {match.paused ? (
        <div className="match-overlay">
          <PauseSheet
            onResume={() => match.setPaused(false)}
            onHelp={onHelp}
            onMenu={onMenu}
          />
        </div>
      ) : null}
    </>
  )
}
