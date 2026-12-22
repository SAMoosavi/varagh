import './pasur.css'
import { useEffect, useRef, useState } from 'react'
import {
  cardKey,
  CardButton,
  CardFace,
  CardFrame,
  cardName,
  sortHand,
  type Card,
} from '../../cards'
import { t, type Locale } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'
import type { BoardProps, LegalMove, PasurState } from '../registry'
import { seatName } from './announce'
import { DealSummaryPanel } from './Summary'

const fillNotice = (template: string, params: Record<string, string>): string =>
  Object.entries(params).reduce(
    (text, [name, value]) => text.replace(`{${name}}`, value),
    template,
  )

/** The legal moves for one hand card, in the engine's order (empty when it is not playable). */
export function optionsFor(state: PasurState, card: Card): LegalMove[] {
  const key = cardKey(card)
  return state.legal.filter((move) => cardKey(move.card) === key)
}

/** Return focus to the card that opened the picker, or the first legal card, or the table. */
function focusAfterPicker(card: Card, locale: Locale): void {
  const rail = document.querySelector<HTMLElement>('[data-testid="hand-rail"]')
  const buttons =
    rail === null ? [] : Array.from(rail.querySelectorAll<HTMLButtonElement>('.card-button'))
  const name = cardName(card, locale)
  const target =
    buttons.find((button) => button.getAttribute('aria-label') === name) ??
    buttons.find((button) => button.dataset.legal === 'true') ??
    document.querySelector<HTMLElement>('[data-testid="table"]')
  target?.focus()
}

interface Pending {
  seq: number
  card: Card
  options: LegalMove[]
}

function SeatStats({
  seat,
  state,
  locale,
}: {
  seat: 0 | 1
  state: PasurState
  locale: Locale
}) {
  return (
    <dl className="pasur__stats">
      <div className="pasur__stat">
        <dt>{t('pasur.pile')}</dt>
        <dd dir="ltr" data-testid={`pasur-pile-${seat}`}>
          {formatNumber(state.pile_counts[seat] ?? 0, locale)}
        </dd>
      </div>
      <div className="pasur__stat">
        <dt>{t('pasur.surs')}</dt>
        <dd dir="ltr" data-testid={`pasur-surs-${seat}`}>
          {formatNumber(state.surs[seat] ?? 0, locale)}
        </dd>
      </div>
      <div className="pasur__stat">
        <dt>{t('pasur.score')}</dt>
        <dd dir="ltr" data-testid={`pasur-score-${seat}`}>
          {formatNumber(state.scores[seat] ?? 0, locale)}
        </dd>
      </div>
    </dl>
  )
}

function PasurBoard({ match, view, state, pauseRef }: BoardProps & { state: PasurState }) {
  const locale = useLocale()
  const [pending, setPending] = useState<Pending | null>(null)
  const activePending = pending !== null && pending.seq === view.seq ? pending : null
  const firstOption = useRef<HTMLButtonElement>(null)
  const restoreCard = useRef<Card | null>(null)

  useEffect(() => {
    if (activePending !== null) firstOption.current?.focus()
  }, [activePending])

  useEffect(() => {
    const card = restoreCard.current
    if (card === null) return
    restoreCard.current = null
    focusAfterPicker(card, locale)
  }, [view.seq, locale])

  const play = (card: Card, take: Card[]): void => {
    restoreCard.current = card
    setPending(null)
    match.act({ game: 'pasur', action: { type: 'play_card', card, take } })
  }

  const onCard = (card: Card): void => {
    if (state.phase !== 'playing' || state.current !== 0) return
    const options = optionsFor(state, card)
    const only = options[0]
    if (only === undefined) return
    if (options.length === 1) {
      play(card, only.take)
      return
    }
    setPending({ seq: view.seq, card, options })
  }

  const cancelPicker = (card: Card): void => {
    setPending(null)
    focusAfterPicker(card, locale)
  }

  const notices: string[] = []
  const action = state.last_action
  if (action !== null) {
    if (action.sur) {
      notices.push(
        fillNotice(t('pasur.sur'), {
          name: seatName(action.seat, locale),
          card: cardName(action.card, locale),
        }),
      )
    }
    if (action.no_sur === 'jack') notices.push(t('pasur.noSurJack'))
    if (action.no_sur === 'last') notices.push(t('pasur.noSurLast'))
    if (action.sweep.length > 0 && action.sweeper !== null) {
      notices.push(
        fillNotice(t('pasur.sweep'), {
          count: formatNumber(action.sweep.length, locale),
          name: seatName(action.sweeper, locale),
        }),
      )
    }
    if (action.dealt) notices.push(t('pasur.dealt'))
  }

  const picker =
    activePending === null ? null : (
      <section
        className="pasur__picker"
        data-testid="capture-picker"
        aria-labelledby="pasur-capture-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            cancelPicker(activePending.card)
          }
        }}
      >
        <h2 className="pasur__picker-title" id="pasur-capture-title">
          {fillNotice(t('pasur.capture.title'), {
            card: cardName(activePending.card, locale),
          })}
        </h2>
        <div className="pasur__options">
          {activePending.options.map((option, index) => {
            const label = option.take
              .map((card) => cardName(card, locale))
              .join(locale === 'fa' ? '، ' : ', ')
            return (
              <button
                key={option.take.map(cardKey).join('+')}
                ref={index === 0 ? firstOption : undefined}
                type="button"
                className="pasur__option"
                data-testid="capture-option"
                aria-label={label}
                onClick={() => play(activePending.card, option.take)}
              >
                {option.take.map((card) => (
                  <span className="pasur__option-card" key={cardKey(card)}>
                    <CardFrame size={28}>
                      <CardFace card={card} />
                    </CardFrame>
                  </span>
                ))}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          className="pasur__picker-cancel"
          data-testid="capture-cancel"
          onClick={() => cancelPicker(activePending.card)}
        >
          {t('pasur.capture.cancel')}
        </button>
      </section>
    )

  const summary =
    state.phase !== 'deal_complete' || state.last_deal === null ? null : (
      <section
        className="hand-panel pasur__summary-panel"
        data-testid="hand-summary"
        aria-labelledby="pasur-deal-title"
      >
        <h2 className="hand-panel__title" id="pasur-deal-title">
          {t('pasur.summary.title')}
        </h2>
        <DealSummaryPanel deal={state.last_deal} />
        <button
          type="button"
          className="hand-panel__action"
          data-testid="begin-next-deal"
          onClick={() => match.act({ game: 'pasur', action: { type: 'begin_next_deal' } })}
        >
          {t('pasur.nextDeal')}
        </button>
      </section>
    )

  const error =
    match.error === null ? null : (
      <p className="match-error" role="alert" data-error={match.error}>
        {t('match.error')}
      </p>
    )

  return (
    <main
      className="pasur"
      data-testid="table"
      data-seq={view.seq}
      data-phase={state.phase}
      data-game="pasur"
      inert={match.paused}
      tabIndex={-1}
    >
      <header className="pasur__header" data-testid="table-header">
        <div className="pasur__header-slot">
          <button
            type="button"
            ref={pauseRef}
            className="header__pause"
            data-testid="pause"
            onClick={() => match.setPaused(true)}
          >
            {t('match.pause')}
          </button>
        </div>
        <span className="pasur__title">
          {`${t(`difficulty.${view.difficulty}`)} · ${t('pasur.deal')} ${formatNumber(state.hand_no, locale)}`}
        </span>
        <p className="pasur__target">
          {t('pasur.target')} <span dir="ltr">{formatNumber(state.target, locale)}</span>
        </p>
      </header>

      <div className="pasur__board">
        <section className="pasur__row" data-testid="pasur-opponent">
          <div className="pasur__seat-head">
            <span className="pasur__name">{t('pasur.opponent')}</span>
            <span className="pasur__meta">
              {t('pasur.cards')}{' '}
              <b dir="ltr">{formatNumber(state.hand_counts[1], locale)}</b>
            </span>
            {state.phase === 'playing' && state.current === 1 ? (
              <span className="pasur__turn" data-testid="pasur-turn">
                {t('pasur.opponentTurn')}
              </span>
            ) : null}
          </div>
          <SeatStats seat={1} state={state} locale={locale} />
        </section>

        <section className="pasur__middle">
          {error}
          <p className="pasur__deck" data-testid="pasur-deck">
            {t('pasur.deck')}{' '}
            <b dir="ltr">{formatNumber(state.deck_count, locale)}</b>
          </p>
          <div className="pasur__table-cards" data-testid="table-cards">
            {state.table.map((card) => (
              <span className="pasur__table-card" key={cardKey(card)}>
                <CardFrame size={44}>
                  <CardFace card={card} />
                </CardFrame>
              </span>
            ))}
          </div>
          {notices.length === 0 ? null : (
            <div className="pasur__notices" data-testid="pasur-notices">
              {notices.map((notice) => (
                <p className="pasur__notice" key={notice}>
                  {notice}
                </p>
              ))}
            </div>
          )}
          {summary ?? picker}
        </section>

        <section className="pasur__row pasur__row--self" data-testid="pasur-self">
          <div className="pasur__seat-head">
            <span className="pasur__name">{t('seat.you')}</span>
            <span className="pasur__meta">
              {t('pasur.cards')}{' '}
              <b dir="ltr">{formatNumber(state.hand_counts[0], locale)}</b>
            </span>
            {state.phase === 'playing' && state.current === 0 ? (
              <span className="pasur__turn" data-testid="pasur-turn">
                {t('seat.yourTurn')}
              </span>
            ) : null}
          </div>
          <SeatStats seat={0} state={state} locale={locale} />
          {state.your_hand.length === 0 ? null : (
            <div className="pasur__hand" data-testid="hand-rail">
              {sortHand(state.your_hand).map((card) => {
                const legal = state.phase === 'playing' && optionsFor(state, card).length > 0
                return (
                  <CardButton
                    key={cardKey(card)}
                    card={card}
                    size={64}
                    legal={legal}
                    dim={state.phase === 'playing' && !legal}
                    selected={
                      activePending !== null &&
                      cardKey(activePending.card) === cardKey(card)
                    }
                    onPlay={onCard}
                  />
                )
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

export function Board({ match, view, pauseRef }: BoardProps) {
  return view.state.game === 'pasur' ? (
    <PasurBoard match={match} view={view} state={view.state} pauseRef={pauseRef} />
  ) : null
}
