import { useEffect, useRef } from 'react'
import { SuitGlyph, SUITS, type Card } from '../cards'
import { AuctionPanel } from '../components/AuctionPanel'
import { HandSummaryPanel } from '../components/HandSummaryPanel'
import { PauseSheet } from '../components/PauseSheet'
import type { SeatInfo, SeatPosition } from '../components/Seat'
import { Table } from '../components/Table'
import { useAnnouncement } from '../game/announce'
import { NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../game/seats'
import type { Match } from '../game/useMatch'
import { t } from '../i18n'
import { formatNumber } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'
import type { MatchView } from '../ipc/types'
import { MatchEnd } from './MatchEnd'

export interface MatchProps {
  match: Match
  onMenu: () => void
  onHelp: () => void
}

/** The board for one seat: seats, trick, score, trump and hand all come from the view (plan D2). */
function seatsOf(view: MatchView): Record<SeatPosition, SeatInfo> {
  const onTurn = view.phase === 'trump_call' || view.phase === 'playing'
  const seat = (position: SeatPosition): SeatInfo => ({
    name: t(NAME_OF[position]),
    team: TEAM_OF[position],
    tricks: ofTeam(view.tricks_won, TEAM_OF[position]),
    // The turn ring is the only directional cue and it mirrors with the board (design brief).
    active: onTurn && view.current === position,
    hakem: view.hakem === position,
    marker: onTurn && position === view.you && view.current === view.you ? t('seat.yourTurn') : '',
  })

  return {
    south: seat('south'),
    west: seat('west'),
    north: seat('north'),
    east: seat('east'),
  }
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
  const summary = view.phase === 'hand_complete' ? view.last_hand : null
  // The hand ends as soon as one team takes seven tricks, so the loser may still hold cards: they
  // are not playable and must not sit under the summary as a lone dimmed face.
  const cards = view.phase === 'hand_complete' ? [] : view.your_hand

  // No pill before the call (there is no trump yet) and none under the hand summary.
  const trump =
    view.trump === null || view.phase === 'hand_complete' ? null : (
      <p className="trump-pill" data-testid="trump-pill">
        <SuitGlyph suit={view.trump} size={16} />
        <span>{t(`suit.${view.trump}`)}</span>
      </p>
    )

  const auction =
    view.phase === 'auction' ? (
      <AuctionPanel
        view={view}
        onBid={(amount) => match.act({ type: 'bid', amount })}
        onPass={() => match.act({ type: 'pass' })}
      />
    ) : null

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
        title={`${t(`difficulty.${view.difficulty}`)} · ${t('match.hand')} ${formatNumber(view.hand_no, locale)}`}
        inert={match.paused}
        seats={seatsOf(view)}
        score={{
          yourTeam: ofTeam(view.scores, myTeam),
          theirTeam: ofTeam(view.scores, otherTeam(myTeam)),
        }}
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
        pill={trump}
        trick={trick}
        winner={winner}
        prompt={
          <>
            {error}
            {auction ?? trumpChooser ?? handDone}
          </>
        }
        seq={view.seq}
        phase={view.phase}
        hand={{
          cards,
          legal: view.legal,
          onPlay: (card: Card) => match.act({ type: 'play_card', card }),
          // Only a live trick dims an unplayable card; the trump call must stay fully legible.
          dimUnplayable: view.phase === 'playing',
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
