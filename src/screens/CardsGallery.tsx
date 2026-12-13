import { useState } from 'react'
import { CARD_BACK, CardBack, CardButton, CardFace, CardFrame, cardName, cards } from '../cards'
import type { Card } from '../cards'
import { t } from '../i18n'
import { formatNumber } from '../i18n/format'
import { useLocale } from '../i18n/useLocale'

// Design brief, Card anatomy: the proof surface for AC-32. Plain on purpose — a dev route, not a
// product screen. Both widths are always rendered; the grayscale toggle is one CSS filter.
const SIZES = [96, 220] as const

const SAMPLE: Array<{ card: Card; size: number; legal: boolean }> = [
  { card: { rank: 'Q', suit: 'hearts' }, size: 48, legal: true },
  { card: { rank: 'A', suit: 'spades' }, size: 48, legal: true },
  { card: { rank: '7', suit: 'clubs' }, size: 32, legal: true },
  { card: { rank: 'K', suit: 'diamonds' }, size: 48, legal: false },
]

export function CardsGallery() {
  const locale = useLocale()
  const [gray, setGray] = useState(false)

  return (
    <main className="gallery" data-testid="gallery">
      <h1 className="gallery__title">{t('gallery.title')}</h1>

      <button
        type="button"
        className="gallery__toggle"
        aria-pressed={gray}
        onClick={() => setGray(!gray)}
      >
        {t('gallery.grayscale')}
      </button>

      <div className="gallery__grids" data-gray={gray}>
        {SIZES.map((size) => (
          <section key={size}>
            <h2 className="gallery__heading" dir="ltr">
              {formatNumber(size, locale)} px
            </h2>
            <div className="gallery__grid" data-gallery={size}>
              {cards().map((card) => (
                <div
                  key={`${card.rank}-${card.suit}`}
                  className="gallery__card"
                  data-card={`${card.rank}-${card.suit}`}
                  role="img"
                  aria-label={cardName(card, locale)}
                >
                  <CardFrame size={size}>
                    <CardFace card={card} />
                  </CardFrame>
                </div>
              ))}
              <div
                className="gallery__card"
                data-card={CARD_BACK}
                role="img"
                aria-label={t('gallery.back')}
              >
                <CardFrame size={size}>
                  <CardBack />
                </CardFrame>
              </div>
            </div>
          </section>
        ))}
      </div>

      <h2 className="gallery__heading">{t('gallery.hand')}</h2>
      <div className="gallery__hand">
        {SAMPLE.map(({ card, size, legal }) => (
          <CardButton key={`${card.rank}-${card.suit}`} card={card} size={size} legal={legal} />
        ))}
      </div>
    </main>
  )
}
