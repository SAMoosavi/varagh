import { useLocale } from '../i18n/useLocale'
import { cardName } from './cardName'
import { CardFace } from './CardFace'
import { CardFrame } from './CardFrame'
import type { Card } from './types'

export interface CardButtonProps {
  card: Card
  /** Defaults to a legal card: playable, lifting on hover/focus. */
  legal?: boolean
  size?: number
  onPlay?: (card: Card) => void
}

/**
 * A hand card. Illegal cards stay focusable and announce `aria-disabled` (never `disabled`), so
 * keyboard and screen-reader players can still reach them (AC-45/47).
 */
export function CardButton({ card, legal = true, size = 64, onPlay }: CardButtonProps) {
  const locale = useLocale()

  return (
    <button
      type="button"
      className="card-button"
      data-legal={legal}
      data-testid="card-button"
      aria-disabled={!legal}
      aria-label={cardName(card, locale)}
      onClick={legal ? () => onPlay?.(card) : undefined}
    >
      <CardFrame size={size}>
        <CardFace card={card} />
      </CardFrame>
    </button>
  )
}
