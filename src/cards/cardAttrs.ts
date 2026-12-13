import type { Card } from './types'

/**
 * Everything a card surface derives from its state, kept out of the component so the two rules that
 * are easy to get wrong stay testable without a DOM:
 *
 * - `dim` is the dimmed illegal treatment, and it is *not* the same as "not playable now". The
 *   hākem's five cards on the trump screen are playable-in-principle but `legal` is empty for every
 *   seat that is not on turn, so opacity must follow `dim`, never `legal`.
 * - only a legal card gets a handler, so an illegal tap scrolls and announces but never acts.
 */
export interface CardAttrs {
  'data-legal': boolean
  'data-dim': boolean
  'aria-disabled': boolean
  onClick: (() => void) | undefined
}

export const cardAttrs = (
  card: Card,
  legal: boolean,
  dim: boolean,
  onPlay: ((card: Card) => void) | undefined,
): CardAttrs => ({
  'aria-disabled': !legal,
  'data-dim': dim,
  'data-legal': legal,
  onClick: legal ? () => onPlay?.(card) : undefined,
})
