import { useEffect, useRef } from 'react'
import { NAME_OF } from '../../game/ring'
import { t } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { MatchView, Seat } from '../../ipc/types'

// Wire order, kept local so this module does not pull the shared contract into the registry's
// import graph (which would cycle back through `GAME_IDS`).
const SEATS = ['south', 'east', 'north', 'west'] as const

export interface AuctionPanelProps {
  view: MatchView
  onBid: (amount: number) => void
  onPass: () => void
}

/**
 * The auction (AC-8…AC-15): whose turn, the best bid and its holder, every seat's last action and
 * the exact legal set the engine offered. A bid is one tap; Pass carries the forced-opening line
 * when the engine forbids it. Nothing here derives a rule: `auction.legal_bids` and `may_pass` are
 * the engine's answer and are rendered as given.
 */
export function AuctionPanel({ view, onBid, onPass }: AuctionPanelProps) {
  const locale = useLocale()
  const auction = view.auction
  const firstBid = useRef<HTMLButtonElement>(null)
  const yourTurn = view.phase === 'auction' && view.current === view.you
  const forced = !auction?.may_pass

  // AC-14: focus enters the panel on the human's turn, so a keyboard player bids without hunting.
  // Keyed on the view, so every new turn re-focuses once and typing does not steal it back.
  useEffect(() => {
    if (yourTurn) firstBid.current?.focus()
  }, [yourTurn, view.seq])

  if (auction === null) return null

  const best = auction.high
  const holder = (index: number): string => {
    const amount = auction.bids[index] ?? null
    if (auction.passed[index] === true) return t('auction.passed')
    if (amount === null) return t('auction.waiting')
    return formatNumber(amount, locale)
  }

  return (
    <section className="auction" data-testid="auction" aria-labelledby="auction-title">
      <h2 className="auction__title" id="auction-title">
        {t('auction.title')}
      </h2>

      <p className="auction__turn" data-testid="auction-turn">
        {yourTurn
          ? t('auction.yourTurn')
          : t('auction.turn').replace('{name}', t(NAME_OF[view.current]))}
      </p>

      <p className="auction__best" data-testid="auction-best">
        {best === null
          ? t('auction.noBid')
          : `${t('auction.best')}: ${formatNumber(best.amount, locale)} · ${t(NAME_OF[best.seat])}`}
      </p>

      <ul className="auction__seats" data-testid="auction-seats">
        {SEATS.map((seat: Seat, index) => (
          <li
            key={seat}
            className="auction__seat"
            data-seat={seat}
            data-current={seat === view.current}
          >
            <span className="auction__name">{t(NAME_OF[seat])}</span>
            <span className="auction__value">{holder(index)}</span>
          </li>
        ))}
      </ul>

      {forced ? (
        <p className="auction__forced" id="auction-forced" data-testid="auction-forced">
          {t('auction.forced')}
        </p>
      ) : null}

      <div className="auction__grid" role="group" aria-labelledby="auction-title">
        {auction.legal_bids.map((amount, index) => (
          <button
            key={amount}
            type="button"
            ref={index === 0 ? firstBid : undefined}
            className="auction__bid"
            data-testid="auction-bid"
            data-amount={amount}
            disabled={!yourTurn}
            onClick={() => onBid(amount)}
          >
            {formatNumber(amount, locale)}
          </button>
        ))}
      </div>

      <button
        type="button"
        className="auction__pass"
        data-testid="auction-pass"
        data-available={auction.may_pass}
        disabled={!auction.may_pass || !yourTurn}
        aria-describedby={forced ? 'auction-forced' : undefined}
        onClick={onPass}
      >
        {t('auction.pass')}
      </button>
    </section>
  )
}
