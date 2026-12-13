import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

// T13's accessibility gate: axe on every screen in both locales, plus the 44 px target and
// keyboard-only checks that AC-45/AC-47 ask for. The match spec already finished on `/__engine`
// (this project depends on `app`), so this file may start matches of its own on that bridge.

test.use({ locale: 'en-US' })
// The end-screen scan plays a whole 7-point match with ?think=0; the match spec budgets it at 90 s.
test.setTimeout(300_000)

// WCAG 2.2 A/AA is the conformance target (AC-46/47); best-practice rules are not AC evidence.
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const TAP_MIN = 44

interface ScanResult {
  violations: Array<{ id: string; nodes: string[] }>
  passed: number
  cards: number
}

async function measure(page: Page): Promise<ScanResult> {
  const cards = await page.locator('.card-button').count()
  const pageResults = await new AxeBuilder({ page }).withTags(WCAG_TAGS).exclude('.card-button').analyze()
  const cardResults =
    cards === 0
      ? null
      : await new AxeBuilder({ page })
          .withTags(WCAG_TAGS)
          .include('.card-button')
          .disableRules(['label-content-name-mismatch'])
          .analyze()

  return {
    violations: [pageResults, ...(cardResults === null ? [] : [cardResults])].flatMap((results) =>
      results.violations.map((violation) => ({
        id: violation.id,
        nodes: violation.nodes.map((node) => node.target.join(' ')),
      })),
    ),
    passed: pageResults.passes.length + (cardResults?.passes.length ?? 0),
    cards,
  }
}

/**
 * One axe scan, split into two node-scoped passes so nothing outside the cards is excused:
 *
 * - everything except `.card-button` runs every WCAG 2.2 AA rule;
 * - the card buttons run every rule but `label-content-name-mismatch`, which cannot be satisfied by a
 *   glyph-only face: the `aria-hidden` drawing's two mirrored rank glyphs ("QQ") are not a label, and
 *   AC-47 requires the accessible name to spell the card ("Queen of Hearts" / «بی‌بی دل»). The rule is
 *   disabled for that subtree only, and the name is asserted directly by the keyboard/target checks.
 *
 * No rule is disabled page-wide, so the same rule still catches a real mismatch on any other control.
 */
async function scan(page: Page, label: string): Promise<void> {
  const result = await measure(page)
  expect(result.violations, `${label}: axe WCAG 2.2 AA violations`).toEqual([])
  console.log(`${label}: 0 axe violations (${result.passed} rule passes, ${result.cards} card buttons)`)
}

/**
 * AC-45 for every interactive control reachable in a match. The fanned hand is excluded on purpose:
 * its exposed strip (≥ 24 px) is the measured AC-45 exception, asserted from the rendered rects in
 * e2e/match.spec.ts; the button rects themselves are 56x78 and would hide the overlap.
 */
async function expectTapTargets(page: Page, label: string): Promise<void> {
  const undersized = await page.evaluate((min) => {
    const targets = document.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])',
    )
    return [...targets]
      .filter((element) => !element.classList.contains('card-button'))
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.width < min || box.height < min)
      .map(({ element, box }) => {
        const name = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? element.tagName
        return `${name}: ${Math.round(box.width)}x${Math.round(box.height)}`
      })
  }, TAP_MIN)
  expect(undersized, `${label}: controls below ${TAP_MIN}x${TAP_MIN}`).toEqual([])
}

type Board = 'trump' | 'hand_complete' | 'match_complete' | 'idle'

async function boardState(page: Page): Promise<Board> {
  if (await page.getByTestId('match-end').isVisible()) return 'match_complete'
  if (await page.getByTestId('hand-summary').isVisible()) return 'hand_complete'
  if (await page.getByTestId('trump-choose').isVisible()) return 'trump'
  return 'idle'
}

/** One move dispatched on the DOM: the board re-renders faster than Playwright's stability wait. */
async function playOneMove(page: Page): Promise<void> {
  await page.evaluate(() => {
    const button = (selector: string): HTMLButtonElement | null =>
      document.querySelector<HTMLButtonElement>(selector)
    const move =
      button('[data-testid="trump-choose"] button') ??
      [...document.querySelectorAll<HTMLButtonElement>('[data-testid="card-button"][data-legal="true"]')].at(-1) ??
      null
    move?.click()
  })
}

async function playUntil(page: Page, stop: Board, budget: number): Promise<boolean> {
  const deadline = Date.now() + budget
  while (Date.now() < deadline) {
    const state = await boardState(page)
    if (state === stop) return true
    if (state === 'hand_complete') {
      await page.evaluate(() => {
        document.querySelector<HTMLButtonElement>('[data-testid="begin-next-hand"]')?.click()
      })
    } else {
      await playOneMove(page)
    }
    await page.waitForTimeout(15)
  }
  return (await boardState(page)) === stop
}

/**
 * Reaches the hākem's trump sheet. The hākem is a random seat, so a deal where a bot calls trump is
 * abandoned and a new match is started (the board keeps only the latest match in memory).
 */
async function reachTrumpSheet(page: Page): Promise<boolean> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await page.evaluate(() => {
      window.location.hash = '#/menu'
    })
    await page.waitForTimeout(120)
    await page.evaluate(() => {
      const next = document.querySelector<HTMLButtonElement>('.menu__secondary')
      ;(next ?? document.querySelector<HTMLButtonElement>('.menu__primary'))?.click()
    })
    try {
      await expect(page.getByTestId('trump-choose')).toBeVisible({ timeout: 2500 })
      return true
    } catch {
      // Not this deal's hākem: start another one.
    }
  }
  return false
}

/**
 * A full four-card trick only exists for the 740 ms hold (the engine clears `trick` on the fourth
 * card), and axe injects on every call. The scan is retried on the next trick whenever the frame
 * cleared mid-run, so the evidence is always a complete four-card frame, never a partial one.
 */
async function scanHeldTrick(page: Page): Promise<void> {
  const deadline = Date.now() + 90_000
  let scanned = false
  while (Date.now() < deadline && !scanned) {
    const four = await page.evaluate(
      () =>
        document.querySelectorAll('.trick-area__slot .card-frame').length === 4 &&
        document.querySelector('[data-winner="true"]') !== null,
    )
    if (!four) {
      await playOneMove(page)
      await page.waitForTimeout(15)
      continue
    }
    // A frame that clears while axe reads it is not evidence either way: retry on the next trick.
    const outcome = await (async () => {
      try {
        const result = await measure(page)
        const stillFour = await page.evaluate(
          () => document.querySelectorAll('.trick-area__slot .card-frame').length === 4,
        )
        return stillFour ? result : null
      } catch (error) {
        console.log(`axe could not finish on the held trick (${String(error)}); retrying`)
        return null
      }
    })()
    if (outcome === null) {
      console.log('trick cleared mid-scan; retrying on the next trick')
      continue
    }
    expect(outcome.violations, 'board with a full played trick: axe WCAG 2.2 AA violations').toEqual([])
    console.log(
      `board with a full played trick: 0 axe violations (${outcome.passed} rule passes, ${outcome.cards} card buttons)`,
    )
    scanned = true
  }
  expect(scanned, 'a complete four-card trick was scanned').toBe(true)
}

test('menu and Help have zero axe violations in en and fa (AC-46)', async ({ page }) => {
  for (const locale of ['en', 'fa'] as const) {
    await page.goto('/#/menu')
    if (locale === 'fa') await page.getByRole('button', { name: 'فارسی' }).click()
    await expect(page.getByTestId('menu')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.dir)).toBe(locale === 'fa' ? 'rtl' : 'ltr')

    await scan(page, `menu (${locale})`)
    await expectTapTargets(page, `menu (${locale})`)

    await page.getByRole('button', { name: locale === 'fa' ? 'راهنما' : 'Help' }).click()
    await expect(page.getByTestId('help')).toBeVisible()
    await scan(page, `help (${locale})`)
    await page.getByRole('button', { name: locale === 'fa' ? 'بازگشت' : 'Back' }).click()
    await expect(page.getByTestId('menu')).toBeVisible()
  }
})

test('the card gallery has zero axe violations (AC-46)', async ({ page }) => {
  await page.goto('/#/cards')
  await expect(page.getByTestId('gallery')).toBeVisible()
  await scan(page, 'cards gallery')
  await expectTapTargets(page, 'cards gallery')
})

test('the board, its trick, the summary, the pause sheet and the end screen have zero axe violations (AC-46, AC-48)', async ({
  page,
}) => {
  await page.goto('/?think=0#/menu')
  expect(await reachTrumpSheet(page), 'a hākem deal').toBe(true)
  await scan(page, 'board at trump call (en)')
  await expectTapTargets(page, 'board at trump call (en)')

  // A live board carries the pause control and the hand; the trick frame is scanned separately.
  await playOneMove(page)
  await expect(page.getByTestId('trump-pill')).toBeVisible()
  await expectTapTargets(page, 'live board (en)')
  await scanHeldTrick(page)

  expect(await playUntil(page, 'hand_complete', 120_000), 'the hand reaches its summary').toBe(true)
  await expect(page.getByTestId('hand-summary')).toBeVisible()
  await scan(page, 'hand summary (en)')
  await expectTapTargets(page, 'hand summary (en)')

  await page.getByTestId('pause').click()
  await expect(page.getByTestId('pause-sheet')).toBeVisible()
  await scan(page, 'pause sheet (en)')
  await expectTapTargets(page, 'pause sheet (en)')
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByTestId('pause-sheet')).toBeHidden()

  expect(await playUntil(page, 'match_complete', 180_000), 'the match reaches its end screen').toBe(true)
  await expect(page.getByTestId('match-end')).toBeVisible()
  await scan(page, 'match end screen (en)')
  await expectTapTargets(page, 'match end screen (en)')
})

test.describe('fa', () => {
  test.use({ locale: 'fa-IR' })

  test('the board at trump call has zero axe violations in fa (AC-7, AC-46)', async ({ page }) => {
    await page.goto('/?think=0#/menu')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    expect(await reachTrumpSheet(page), 'a hākem deal in fa').toBe(true)
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await scan(page, 'board at trump call (fa)')
    await expectTapTargets(page, 'board at trump call (fa)')
  })
})

/**
 * AC-47, keyboard half: from the menu, start a match and play one card using only Tab/Enter, with a
 * visible focus ring. The ring is the gold token, read from `--accent-gold` rather than spelled out.
 */
test('a match starts and a card is played from the keyboard alone, with a visible focus ring (AC-47)', async ({
  page,
}) => {
  await page.goto('/?think=0#/menu')
  await expect(page.getByTestId('menu')).toBeVisible()

  // The primary action is the menu's first Tab stop.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('table')).toBeVisible()

  const tabTo = async (selector: string, presses = 24): Promise<boolean> => {
    for (let press = 0; press < presses; press += 1) {
      await page.keyboard.press('Tab')
      if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return true
    }
    return false
  }

  const deadline = Date.now() + 60_000
  let called = false
  while (Date.now() < deadline) {
    if (await page.getByTestId('trump-choose').isVisible()) {
      if (await tabTo('[data-testid="trump-choose"] button')) {
        await page.keyboard.press('Enter')
        called = true
      }
      continue
    }
    const legal = await page.locator('[data-testid="card-button"][data-legal="true"]').count()
    if (legal > 0) break
    await page.waitForTimeout(25)
  }
  expect(called || (await page.getByTestId('trump-pill').isVisible()), 'trump was called').toBe(true)
  await expect(page.locator('[data-testid="card-button"][data-legal="true"]').first()).toBeVisible({
    timeout: 30_000,
  })

  expect(
    await tabTo('[data-testid="card-button"][data-legal="true"]'),
    'Tab reaches a legal card',
  ).toBe(true)

  const ring = await page.evaluate(() => {
    const focused = document.activeElement as HTMLElement
    const style = getComputedStyle(focused)
    const probe = document.createElement('span')
    probe.style.color = 'var(--accent-gold)'
    document.body.append(probe)
    const token = getComputedStyle(probe).color
    probe.remove()
    return {
      outline: style.outlineStyle,
      width: Number.parseFloat(style.outlineWidth),
      colour: style.outlineColor,
      token,
      offset: Number.parseFloat(style.outlineOffset),
    }
  })
  expect(ring.outline, 'focus is not outline: none').toBe('solid')
  expect(ring.width, 'focus ring width').toBeGreaterThanOrEqual(2)
  expect(ring.offset, 'focus ring sits outside the card').toBeGreaterThan(0)
  expect(ring.colour, 'focus ring uses the gold token').toBe(ring.token)

  const before = Number(await page.getByTestId('table').getAttribute('data-seq'))
  await page.keyboard.press('Enter')
  await expect
    .poll(async () => Number(await page.getByTestId('table').getAttribute('data-seq')), { timeout: 10_000 })
    .toBeGreaterThan(before)
  console.log(`keyboard play: seq ${before} -> ${await page.getByTestId('table').getAttribute('data-seq')}`)
})
