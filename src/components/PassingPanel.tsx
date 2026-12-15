import { useEffect, useRef } from 'react'
import type { Card } from '../cards'
import { t } from '../i18n'
import { formatNumber } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'

/** The engine's pass vocabulary (`crates/hokm-engine/src/bidel/passing.rs`), mirrored here. */
export type PassDirection = 'right' | 'left' | 'across'

/** Hands 1–3 pass and hand 4 does not; hand 5 is hand 1 again (AC-3). The engine owns the rule;
 *  this is the one table the board needs to name the direction in words and a glyph. */
const CYCLE: readonly (PassDirection | null)[] = [null, 'right', 'left', 'across']

export function passingDirection(handNo: number): PassDirection | null {
  return CYCLE[handNo % 4] ?? null
}

export interface PassingPanelProps {
  chosen: readonly Card[]
  direction: PassDirection
  /** Confirm has been sent: the other three seats are still choosing and nothing more may be sent. */
  waiting: boolean
  onUndo: () => void
  onConfirm: () => void
}

/** One arrow per direction, drawn once: right, left, up (the partner across the table). */
const ARROW: Record<PassDirection, string> = {
  right: 'M2 8h9M8 4l4 4-4 4',
  left: 'M14 8H5M8 4 4 8l4 4',
  across: 'M8 14V5M4 8l4-4 4 4',
}

/**
 * The Bidel exchange (AC-3, AC-4): three cards go to the same seat every hand, the panel names the
 * direction in words and a glyph, and Confirm waits for exactly three. The hand carries the pressed
 * state, exactly as the Shelem discard does; this panel only counts and confirms.
 */
export function PassingPanel({ chosen, direction, waiting, onUndo, onConfirm }: PassingPanelProps) {
  const locale = useLocale()
  const exactlyThree = chosen.length === 3
  // AC-17: focus enters the exchange when it opens. A passive region, so it cannot look tappable.
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    section.current?.focus()
  }, [])

  return (
    <section
      ref={section}
      className="passing"
      data-testid="passing"
      data-waiting={waiting}
      tabIndex={-1}
      aria-labelledby="passing-title"
    >
      <h2 className="passing__title" id="passing-title">
        {t('pass.title')}
      </h2>
      <p className="passing__direction">
        <svg
          className="passing__glyph"
          data-direction={direction}
          viewBox="0 0 16 16"
          aria-hidden="true"
          focusable="false"
        >
          <path d={ARROW[direction]} />
        </svg>
        <span>
          {t('pass.direction').replace('{direction}', t(`pass.direction.${direction}`))}
        </span>
      </p>
      {/* One polite live region: the count while choosing, the wait once the cards are gone (AC-4). */}
      <p className="passing__count" data-testid="passing-count" role="status">
        {waiting
          ? t('pass.waiting')
          : t('pass.count').replace('{count}', formatNumber(chosen.length, locale))}
      </p>
      <div className="passing__actions">
        <button
          type="button"
          className="passing__action"
          data-testid="passing-undo"
          disabled={waiting || chosen.length === 0}
          onClick={onUndo}
        >
          {t('pass.undo')}
        </button>
        <button
          type="button"
          className="passing__action"
          data-testid="passing-confirm"
          disabled={waiting || !exactlyThree}
          onClick={onConfirm}
        >
          {t('pass.confirm')}
        </button>
      </div>
    </section>
  )
}
