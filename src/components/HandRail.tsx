import { cardKey, sortHand, type Card } from '../cards'
import { CardButton } from '../cards/CardButton'
import type { CSSProperties } from 'react'

export interface HandRailProps {
  /**
   * The player's cards (engine order) and the subset playable right now (AC-15). `dimUnplayable` is
   * the live-trick illegal treatment: outside a trick — the trump call — cards stay legible.
   */
  hand?: {
    cards: readonly Card[]
    legal: readonly Card[]
    onPlay: (card: Card) => void
    dimUnplayable?: boolean
    /** The widow exchange or Bidel's pass: every card is selectable and a tap toggles it (AC-16). */
    select?: {
      chosen: readonly Card[]
      onToggle: (card: Card) => void
      /** The choice is sent: keep the marks, but no card may change again (Bidel's atomic pass). */
      locked?: boolean
    } | undefined
  } | undefined
}

/** Dev-only placeholder cards for the static board route (`#/table`). */
const PLACEHOLDER_SLOTS = 7

/** Hand card width: 96 px rail minus padding, at the 5:7 card ratio (design brief, Card anatomy). */
const HAND_CARD = 56
/** A full hand. The fan is spaced for thirteen cards and keeps that spacing as cards are played, so
 *  the row never re-shuffles under the player's finger. T11 owns the residual re-centre. */
const FAN = 13
/** The declarer's sixteen cannot fan inside 360 px without burying a card: two rows of eight, every
 *  card fully exposed (AC-7). The row width is the board minus the seven 4 px gaps. */
const ROW = 8
const GAP = 4

/**
 * The board width in CSS px, read from its token so the fan cannot disagree with the layout.
 * `clientWidth` rather than `innerWidth`: when a transient tall panel (the auction) puts a
 * scrollbar on the page, the hand must be measured without it or eight cards wrap into a third row.
 */
const boardWidth = (): number => {
  const token = getComputedStyle(document.documentElement).getPropertyValue('--size-board-width')
  const width = Number.parseFloat(token)
  const available = document.documentElement.clientWidth || window.innerWidth
  return Math.min(available, Number.isFinite(width) ? width : available)
}

/** Bottom rail: action slots either side of the hand, hand cards land in the middle. */
export function HandRail({ hand }: HandRailProps) {
  if (hand === undefined) {
    return (
      <div className="hand-rail" data-testid="hand-rail">
        <div className="hand-rail__action" aria-hidden="true" />
        <div className="hand-rail__cards" aria-hidden="true">
          {Array.from({ length: PLACEHOLDER_SLOTS }, (_, index) => (
            <div className="hand-rail__card" key={index} />
          ))}
        </div>
        <div className="hand-rail__action" aria-hidden="true" />
      </div>
    )
  }

  const cards = sortHand(hand.cards)
  // Which cards are pressable is the engine's answer, never derived here (plan D2, AC-15).
  const legal = new Set(hand.legal.map(cardKey))
  const select = hand.select
  const selectable = select !== undefined && select.locked !== true
  const chosen = new Set((select?.chosen ?? []).map(cardKey))
  const wide = cards.length > FAN
  const card = wide ? Math.min(HAND_CARD, Math.floor((boardWidth() - (ROW - 1) * GAP) / ROW)) : HAND_CARD
  // Thirteen cards in one board width expose 25 px each at 360 px (WCAG 2.2 AA 2.5.8).
  const step = wide ? card : Math.min(HAND_CARD, Math.floor((boardWidth() - HAND_CARD) / (FAN - 1)))

  return (
    <div className="hand-rail" data-testid="hand-rail">
      <div
        className={wide ? 'hand hand--wide' : 'hand'}
        data-testid="hand"
        style={
          {
            '--hand-card': `${card}px`,
            '--hand-step': `${step}px`,
          } as CSSProperties
        }
      >
        {cards.map((held) => {
          const selected = select === undefined ? undefined : chosen.has(cardKey(held))
          return (
            <CardButton
              key={cardKey(held)}
              card={held}
              size={card}
              // The exchange makes every card pressable; a live trick does not (AC-16).
              legal={selectable || legal.has(cardKey(held))}
              dim={
                select === undefined &&
                (hand.dimUnplayable ?? true) &&
                !legal.has(cardKey(held))
              }
              selected={selected}
              onPlay={selectable ? select?.onToggle : hand.onPlay}
            />
          )
        })}
      </div>
    </div>
  )
}
