import { useEffect, useRef, useState } from 'react'
import { cardKey, SuitGlyph, type Card } from '../../cards'
import { Frame } from '../../components/Frame'
import { HandRail } from '../../components/HandRail'
import { Seats } from '../../components/Seats'
import type { SeatPosition, SeatView } from '../../components/Seat'
import { TrickArea } from '../../components/TrickArea'
import { LOCAL, NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import { t } from '../../i18n'
import { formatNumber, formatScore } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { View } from '../../ipc/types'
import type { BoardProps, ShelemState } from '../registry'
import { AuctionPanel } from './AuctionPanel'
import { DiscardPanel } from './DiscardPanel'
import { Summary } from './Summary'

/** The seats on a Shelem table: two teams, no hâkem, and the declarer is named in the header. */
const seatsOf = (state: ShelemState): Record<SeatPosition, SeatView> => {
  const onTurn = state.phase === 'auction' || state.phase === 'discard' || state.phase === 'playing'
  const seat = (side: SeatPosition): SeatView => {
    const turn = onTurn && state.current === side
    return {
      side,
      name: t(NAME_OF[side]),
      tricks: ofTeam(state.tricks_won, TEAM_OF[side]),
      // The turn ring is the only directional cue and it mirrors with the board (design brief).
      active: turn,
      mark: false,
      marker: turn && side === LOCAL ? t('seat.yourTurn') : '',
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

interface ShelemBoardProps {
  match: BoardProps['match']
  view: View
  state: ShelemState
  pauseRef: BoardProps['pauseRef']
}

function ShelemBoard({ match, view, state, pauseRef }: ShelemBoardProps) {
  const locale = useLocale()

  // The exchange's selection (AC-4, AC-16): four of sixteen for the widow, held here because the
  // hand shows it and the panel counts it. The hand number is the selection's owner, so a new
  // exchange starts empty without an effect resetting it.
  const exchange = state.phase === 'discard' ? state.hand_no : null
  const [choice, setChoice] = useState<{ hand: number | null; cards: Card[] }>({
    hand: null,
    cards: [],
  })
  const chosen = choice.hand === exchange ? choice.cards : []

  // AC-40: the auction panel takes focus in on every turn, so it has to hand it on when it closes.
  // Entering the exchange otherwise leaves focus on <body>, and a keyboard player has to Tab the
  // whole board to reach the sixteen cards.
  const phase = state.phase
  const current = state.current
  const focusedPhase = useRef<typeof phase>(phase)
  useEffect(() => {
    const previous = focusedPhase.current
    focusedPhase.current = phase
    if (previous === 'discard' || phase !== 'discard' || current !== LOCAL) return
    document.querySelector<HTMLButtonElement>('[data-testid="hand-rail"] .card-button')?.focus()
  }, [phase, current, view])

  const myTeam = TEAM_OF[LOCAL]
  // AC-24: the contract is on the header for the whole hand — declarer, bid and both teams' running
  // tricks — beside the match score, never instead of it.
  const contractAuction = state.auction
  const declarer = contractAuction.declarer
  const contract =
    declarer === null || contractAuction.high == null ? null : (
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
              ofTeam(state.tricks_won, myTeam),
              ofTeam(state.tricks_won, otherTeam(myTeam)),
              locale,
            )}
          </span>
        </span>
      </span>
    )
  const summary = state.phase === 'hand_complete' ? state.last_hand : null
  // The hand ends as soon as one team takes seven tricks, so the loser may still hold cards: they
  // are not playable and must not sit under the summary as a lone dimmed face.
  const cards = state.phase === 'hand_complete' ? [] : state.your_hand

  // No pill under the hand summary. Shelem says out loud that trump is not set until the declarer
  // leads (AC-18), with a shape as well as the words.
  const trump =
    state.phase === 'hand_complete' ? null : state.trump !== null ? (
      <p className="trump-pill" data-testid="trump-pill">
        <SuitGlyph suit={state.trump} size={16} />
        <span>{t(`suit.${state.trump}`)}</span>
      </p>
    ) : (
      <p className="trump-pill trump-pill--unset" data-testid="trump-pill">
        <span className="trump-pill__shape" aria-hidden="true" />
        <span>{t('trump.unset')}</span>
      </p>
    )

  const auction =
    state.phase === 'auction' ? (
      <AuctionPanel
        view={view}
        onBid={(amount) => match.act({ game: 'shelem', action: { type: 'bid', amount } })}
        onPass={() => match.act({ game: 'shelem', action: { type: 'pass' } })}
      />
    ) : null

  const discarding = state.phase === 'discard' && state.current === LOCAL
  const toggle = (card: Card): void =>
    setChoice((previous) => {
      const cards = previous.hand === exchange ? previous.cards : []
      const holds = cards.some((held) => cardKey(held) === cardKey(card))
      return {
        hand: exchange,
        cards: holds ? cards.filter((held) => cardKey(held) !== cardKey(card)) : [...cards, card],
      }
    })
  const discard = discarding ? (
    <DiscardPanel
      chosen={chosen}
      onUndo={() => setChoice({ hand: exchange, cards: [] })}
      onConfirm={() => {
        const [first, second, third, fourth] = chosen
        if (first === undefined || second === undefined || third === undefined || fourth === undefined) {
          return
        }
        match.act({
          game: 'shelem',
          action: { type: 'discard', cards: [first, second, third, fourth] },
        })
      }}
    />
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
        <Summary hand={summary} myTeam={myTeam} />
        <button
          type="button"
          className="hand-panel__action"
          data-testid="begin-next-hand"
          onClick={() => match.act({ game: 'shelem', action: { type: 'begin_next_hand' } })}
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
  const shown = match.hold ?? state.trick
  const trick = shown === null ? [] : shown.plays.map(([seat, card]) => ({ seat, card }))
  const winner = match.hold === null ? null : match.hold.winner

  const seats = seatsOf(state)
  const seatViews = [seats.north, seats.west, seats.east, seats.south]

  return (
    <Frame
      title={
        <span className="header__stack">
          <span className="header__line">
            {`${t(`difficulty.${view.difficulty}`)} · ${t('match.hand')} ${formatNumber(state.hand_no, locale)}`}
          </span>
          {contract}
        </span>
      }
      inert={match.paused}
      score={{
        yourTeam: ofTeam(state.scores, myTeam),
        theirTeam: ofTeam(state.scores, otherTeam(myTeam)),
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
      phase={state.phase}
      game={view.state.game}
    >
      <Seats
        seats={seatViews}
        center={<TrickArea plays={trick} pill={trump} winner={winner} />}
        rail={
          <>
            {error}
            {auction ?? discard ?? handDone}
            <HandRail
              hand={{
                cards,
                legal: state.legal,
                onPlay: (card: Card) =>
                  match.act({ game: 'shelem', action: { type: 'play_card', card } }),
                // Only a live trick dims an unplayable card; the trump call must stay fully legible.
                dimUnplayable: state.phase === 'playing',
                select: discarding ? { chosen, onToggle: toggle } : undefined,
              }}
            />
          </>
        }
      />
    </Frame>
  )
}

export function Board({ match, view, pauseRef }: BoardProps) {
  return view.state.game === 'shelem' ? (
    <ShelemBoard match={match} view={view} state={view.state} pauseRef={pauseRef} />
  ) : null
}
