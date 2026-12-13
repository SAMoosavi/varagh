import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Ratchet on the token file itself: a control boundary or a text pair may never drift under its
// WCAG minimum. Colours are read from tokens.css, so this catches an edit, not a duplicate list.
const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8')

const token = (name: string): string => {
  const found = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`))?.[1]
  if (!found) throw new Error(`token --${name} is missing or not a 6-digit hex colour`)
  return found
}

// WCAG 2.2 relative luminance: sRGB channels are linearised with the 0.04045 knee, not squared.
const channel = (hex: string, offset: number): number => {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

const luminance = (hex: string): number =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5)

const contrast = (a: string, b: string): number =>
  (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

const atLeast = (foreground: string, background: string, min: number): void => {
  const measured = contrast(token(foreground), token(background))
  const label = `--${foreground} vs --${background} = ${measured.toFixed(2)}:1, needs ${min}:1`
  expect(measured, label).toBeGreaterThanOrEqual(min)
}

describe('token contrast', () => {
  it('computes the WCAG ratio, not a rough one', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast(token('surface-felt'), token('text-on-felt'))).toBeCloseTo(11.81, 1)
  })

  // WCAG 2.2 AA 1.4.11: the boundary that identifies a control needs 3:1.
  it('keeps the control boundary visible on the felt', () => {
    atLeast('control-line', 'surface-felt', 3)
  })

  // WCAG 2.2 AA 1.4.3: body text on felt, and the red / ink pips on the card face.
  it('keeps text and pips legible', () => {
    atLeast('text-on-felt', 'surface-felt', 4.5)
    atLeast('text-muted', 'surface-felt', 4.5)
    atLeast('card-red', 'card-face', 4.5)
    atLeast('card-ink', 'card-face', 4.5)
  })
})
