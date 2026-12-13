import type { CSSProperties, ReactNode } from 'react'

/**
 * Sizing, radius, hairline and shadow live here, driven by tokens and one custom property, so a
 * card can never change the page's layout when it enters or leaves (AC-33).
 */
export function CardFrame({ size, children }: { size: number; children: ReactNode }) {
  return (
    <div className="card-frame" style={{ '--card-size': `${size}px` } as CSSProperties}>
      {children}
    </div>
  )
}
