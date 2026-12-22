import type { Card } from '../../cards'
import { t } from '../../i18n'
import { formatNumber } from '../../i18n/format'
import { useLocale } from '../../i18n/useLocale'

export interface DiscardPanelProps {
  chosen: readonly Card[]
  onUndo: () => void
  onConfirm: () => void
}

/**
 * The widow exchange (AC-16): the declarer picks exactly four of sixteen, the count says how many,
 * Undo clears and Confirm waits for exactly four. Selection lives in the board, because the hand is
 * what carries the pressed state; this panel only names the action.
 */
export function DiscardPanel({ chosen, onUndo, onConfirm }: DiscardPanelProps) {
  const locale = useLocale()
  const exactlyFour = chosen.length === 4

  return (
    <section className="discard" data-testid="discard" aria-labelledby="discard-title">
      <h2 className="discard__title" id="discard-title">
        {t('discard.title')}
      </h2>
      {/* A live region: each toggle says how many are selected, without reading the whole hand. */}
      <p className="discard__count" data-testid="discard-count" role="status">
        {t('discard.count').replace('{count}', formatNumber(chosen.length, locale))}
      </p>
      <div className="discard__actions">
        <button
          type="button"
          className="discard__action"
          data-testid="discard-undo"
          disabled={chosen.length === 0}
          onClick={onUndo}
        >
          {t('discard.undo')}
        </button>
        <button
          type="button"
          className="discard__action"
          data-testid="discard-confirm"
          disabled={!exactlyFour}
          onClick={onConfirm}
        >
          {t('discard.confirm')}
        </button>
      </div>
    </section>
  )
}
