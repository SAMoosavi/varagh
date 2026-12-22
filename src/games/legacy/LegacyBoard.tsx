import { useEffect, useRef, useState, type RefObject } from 'react'
import { cardKey, SuitGlyph, SUITS, type Card } from '../../cards'
import { Frame } from '../../components/Frame'
import { HandRail } from '../../components/HandRail'
import { Seats } from '../../components/Seats'
import type { SeatPosition, SeatView } from '../../components/Seat'
import { TrickArea } from '../../components/TrickArea'
import { NAME_OF, ofTeam, otherTeam, TEAM_OF } from '../../game/ring'
import type { Match } from '../../game/useMatch'
import { t } from '../../i18n'
import { formatNumber, formatScore } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { MatchView } from '../../ipc/types'
import { AuctionPanel } from './AuctionPanel'
import { DiscardPanel } from './DiscardPanel'
import { HandSummaryPanel } from './HandSummaryPanel'

/** The board for one seat: seats, trick, score, trump and hand all come from the view (plan D2).
 *  Exported for the board test: the per-seat number is the one place a score could leak a team. */
export function seatsOf(view: MatchView): Record<SeatPosition, SeatView> {
  const onTurn =
    view.phase === 'trump_call' ||
    view.phase === 'playing' ||
    view.phase === 'auction' ||
    view.phase === 'discard'
  const seat = (side: SeatPosition): SeatView => {
    const turn = onTurn && view.current === side
    const marker = turn && side === view.you ? t('seat.yourTurn') : ''
    return {
      side,
      name: t(NAME_OF[side]),
      tricks: ofTeam(view.tricks_won, TEAM_OF[side]),
      // The turn ring is the only directional cue and it mirrors with the board (design brief).
      active: turn,
      mark: view.hakem === side,
      marker,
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

export interface LegacyBoardProps {
  match: Match
  view: MatchView
  /** AC-51: the shell focuses the pause control on Resume; the board renders it. */
  pauseRef: RefObject<HTMLButtonElement | null>
}

export function LegacyBoard({ match, view, pauseRef }: LegacyBoardProps) {
  const locale = useLocale()

  // The exchange's selection (AC-4, AC-16): four of sixteen for the widow, held here because the
  // hand shows it and the panel counts it. The hand number is the selection's owner, so a new
  // exchange starts empty without an effect resetting it.
  const exchange = view.phase === 'discard' ? view.hand_no : null
  const [choice, setChoice] = useState<{ hand: number | null; cards: Card[] }>({
    hand: null,
    cards: [],
  })
  const chosen = choice.hand === exchange ? choice.cards : []

  // AC-40: the auction panel takes focus in on every turn, so it has to hand it on when it closes.
  // Entering the exchange otherwise leaves focus on <body>, and a keyboard player has to Tab the
  // whole board to reach the sixteen cards.
  const phase = view.phase
  const current = view.current
  const focusedPhase = useRef<typeof phase>(phase)
  useEffect(() => {
    const previous = focusedPhase.current
    focusedPhase.current = phase
    if (previous === 'discard' || phase !== 'discard' || current !== view.you) return
    document.querySelector<HTMLButtonElement>('[data-testid="hand-rail"] .card-button')?.focus()
  }, [phase, current, view])

  const myTeam = TEAM_OF[view.you]
  // AC-24: the contract is on the header for the whole hand — declarer, bid and both teams' running
  // tricks — beside the match score, never instead of it.
  const contractAuction = view.auction
  const declarer = contractAuction?.declarer ?? null
  const contract =
    declarer === null || contractAuction?.high == null ? null : (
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
  const pill = trump

  const auction =
    view.phase === 'auction' ? (
      <AuctionPanel
        view={view}
        onBid={(amount) => match.act({ type: 'bid', amount })}
        onPass={() => match.act({ type: 'pass' })}
      />
    ) : null

  const discarding = view.phase === 'discard' && view.current === view.you
  const toggle = (card: Card): void =>
    setChoice((previous) => {
      const cards = previous.hand === exchange ? previous.cards : []
      const holds = cards.some((held) => cardKey(held) === cardKey(card))
      return {
        hand: exchange,
        cards: holds ? cards.filter((held) => cardKey(held) !== cardKey(card)) : [...cards, card],
      }
    })
  const discard =
    discarding ? (
      <DiscardPanel
        chosen={chosen}
        onUndo={() => setChoice({ hand: exchange, cards: [] })}
        onConfirm={() => {
          const [first, second, third, fourth] = chosen
          if (first === undefined || second === undefined || third === undefined || fourth === undefined) {
            return
          }
          match.act({ type: 'discard', cards: [first, second, third, fourth] })
        }}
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

  const seats = seatsOf(view)
  const seatViews = [seats.north, seats.west, seats.east, seats.south]

  return (
    <Frame
      title={
        <span className="header__stack">
          <span className="header__line">
            {`${t(`difficulty.${view.difficulty}`)} · ${t('match.hand')} ${formatNumber(view.hand_no, locale)}`}
          </span>
          {contract}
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
            {auction ?? discard ?? trumpChooser ?? handDone}
            <HandRail
              hand={{
                cards,
                legal: view.legal,
                onPlay: (card: Card) => match.act({ type: 'play_card', card }),
                // Only a live trick dims an unplayable card; the trump call must stay fully legible.
                dimUnplayable: view.phase === 'playing',
                select: discarding ? { chosen, onToggle: toggle } : undefined,
              }}
            />
          </>
        }
      />
    </Frame>
  )
}
