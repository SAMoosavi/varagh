import { useLocale } from '../i18n/useLocale'
import { cardAttrs } from './cardAttrs'
import { cardName } from './cardName'
import { CardFace } from './CardFace'
import { CardFrame } from './CardFrame'
import type { Card } from './types'

export interface CardButtonProps {
  card: Card
  /** Pressable now: the engine's `legal` list said so (AC-15). */
  legal?: boolean
  /** The dimmed illegal treatment; defaults to the playing-phase rule (`!legal`). */
  dim?: boolean
  size?: number
  onPlay?: (card: Card) => void
}

/**
 * A hand card. Cards that are not playable stay focusable and announce `aria-disabled` (never
 * `disabled`), so keyboard and screen-reader players can still reach them.
 */
export function CardButton({ card, legal = true, dim = !legal, size = 64, onPlay }: CardButtonProps) {
  const locale = useLocale()

  return (
    <button
      type="button"
      className="card-button"
      data-testid="card-button"
      aria-label={cardName(card, locale)}
      {...cardAttrs(card, legal, dim, onPlay)}
    >
      <CardFrame size={size}>
        <CardFace card={card} />
      </CardFrame>
    </button>
  )
}
