import type { RefObject } from 'react'
import { SUITS, SuitGlyph, type Card } from '../../cards'
import { Frame } from '../../components/Frame'
import { HandRail } from '../../components/HandRail'
import { Seats } from '../../components/Seats'
import type { SeatPosition, SeatView } from '../../components/Seat'
import { TrickArea } from '../../components/TrickArea'
import { NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import type { Match } from '../../game/useMatch'
import { t } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { MatchView } from '../../ipc/types'
import { HandSummary } from './HandSummary'

/** The Hokm board for one seat (plan D2, D3): seats, trick, score and hand come from the view. */
export function seatsOf(view: MatchView): Record<SeatPosition, SeatView> {
  const onTurn = view.phase === 'trump_call' || view.phase === 'playing'
  const seat = (side: SeatPosition): SeatView => {
    const turn = onTurn && view.current === side
    return {
      side,
      name: t(NAME_OF[side]),
      tricks: ofTeam(view.tricks_won, TEAM_OF[side]),
      // The turn ring is the only directional cue and it mirrors with the board (design brief).
      active: turn,
      mark: view.hakem === side,
      marker: turn && side === view.you ? t('seat.yourTurn') : '',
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

export interface HokmBoardProps {
  match: Match
  view: MatchView
  /** AC-51: the shell focuses the pause control on Resume; the board renders it. */
  pauseRef: RefObject<HTMLButtonElement | null>
}

export function Board({ match, view, pauseRef }: HokmBoardProps) {
  const locale = useLocale()
  const myTeam = TEAM_OF[view.you]
  const summary = view.phase === 'hand_complete' ? view.last_hand : null
  // The hand ends as soon as one team takes seven tricks, so the loser may still hold cards: they
  // are not playable and must not sit under the summary as a lone dimmed face.
  const cards = view.phase === 'hand_complete' ? [] : view.your_hand

  // No pill under the hand summary, and none before the trump call.
  const pill =
    view.phase !== 'hand_complete' && view.trump !== null ? (
      <p className="trump-pill" data-testid="trump-pill">
        <SuitGlyph suit={view.trump} size={16} />
        <span>{t(`suit.${view.trump}`)}</span>
      </p>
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
        <HandSummary hand={summary} myTeam={myTeam} />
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

  // The held trick wins over the live one: for the 740 ms hold after the fourth card the engine has
  // already cleared `trick`, so the board shows the finished frame (and the winner outline) instead.
  const shown = match.hold ?? view.trick
  const trick = shown === null ? [] : shown.plays.map(([seat, card]) => ({ seat, card }))
  const winner = match.hold === null ? null : match.hold.winner

  const seats = seatsOf(view)
  const seatViews = [seats.north, seats.west, seats.east, seats.south]

  return (
    <Frame
      title={
        <span className="header__stack">
          <span className="header__line">
            {`${t(`difficulty.${view.difficulty}`)} · ${t('match.hand')} ${formatNumber(view.hand_no, locale)}`}
          </span>
        </span>
      }
      inert={match.paused}
      score={{
        yourTeam: ofTeam(view.scores, myTeam),
        theirTeam: ofTeam(view.scores, otherTeam(myTeam)),
      }}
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
      phase={view.phase}
      game={view.game}
    >
      <Seats
        seats={seatViews}
        center={<TrickArea plays={trick} pill={pill} winner={winner} />}
        rail={
          <>
            {error}
            {trumpChooser ?? handDone}
            <HandRail
              hand={{
                cards,
                legal: view.legal,
                onPlay: (card: Card) => match.act({ type: 'play_card', card }),
                // Only a live trick dims an unplayable card; the trump call must stay fully legible.
                dimUnplayable: view.phase === 'playing',
              }}
            />
          </>
        }
      />
    </Frame>
  )
}
