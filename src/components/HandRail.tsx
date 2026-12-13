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
  } | undefined
}

/** Dev-only placeholder cards for the static board route (`#/table`). */
const PLACEHOLDER_SLOTS = 7

/** Hand card width: 96 px rail minus padding, at the 5:7 card ratio (design brief, Card anatomy). */
const HAND_CARD = 56
/** A full hand. The fan is spaced for thirteen cards and keeps that spacing as cards are played, so
 *  the row never re-shuffles under the player's finger. T11 owns the residual re-centre. */
const FAN = 13

/** The board width in CSS px, read from its token so the fan cannot disagree with the layout. */
const boardWidth = (): number => {
  const token = getComputedStyle(document.documentElement).getPropertyValue('--size-board-width')
  const width = Number.parseFloat(token)
  return Math.min(window.innerWidth, Number.isFinite(width) ? width : window.innerWidth)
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

  // Which cards are pressable is the engine's answer, never derived here (plan D2, AC-15).
  const legal = new Set(hand.legal.map(cardKey))
  // Thirteen cards in one board width expose 25 px each at 360 px (WCAG 2.2 AA 2.5.8).
  const step = Math.min(HAND_CARD, Math.floor((boardWidth() - HAND_CARD) / (FAN - 1)))

  return (
    <div className="hand-rail" data-testid="hand-rail">
      <div
        className="hand"
        style={
          {
            '--hand-card': `${HAND_CARD}px`,
            '--hand-step': `${step}px`,
          } as CSSProperties
        }
      >
        {sortHand(hand.cards).map((card) => (
          <CardButton
            key={cardKey(card)}
            card={card}
            size={HAND_CARD}
            legal={legal.has(cardKey(card))}
            dim={(hand.dimUnplayable ?? true) && !legal.has(cardKey(card))}
            onPlay={hand.onPlay}
          />
        ))}
      </div>
    </div>
  )
}
