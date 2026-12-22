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
  const cardLike = await page.locator('.card-button, .pasur__option').count()
  const pageResults = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .exclude('.card-button')
    .exclude('.pasur__option')
    .analyze()
  const cardResults =
    cardLike === 0
      ? null
      : await new AxeBuilder({ page })
          .withTags(WCAG_TAGS)
          .include('.card-button')
          .include('.pasur__option')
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
 * One axe scan, split into two node-scoped passes so nothing outside the card drawings is excused:
 *
 * - everything except `.card-button` and `.pasur__option` runs every WCAG 2.2 AA rule;
 * - the card drawings (the hand cards and Pasur's capture-option buttons) run every rule but
 *   `label-content-name-mismatch`, which cannot be satisfied by a glyph-only face: the `aria-hidden`
 *   drawing's two mirrored rank glyphs ("QQ") are not a label, and AC-47 requires the accessible
 *   name to spell the card ("Queen of Hearts" / «بی‌بی دل»). The rule is disabled for those
 *   subtrees only, and the names are asserted directly by the keyboard/target checks and
 *   `pasur.spec.ts`.
 *
 * No rule is disabled page-wide, so the same rule still catches a real mismatch on any other
 * control.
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

type Board = 'trump' | 'passing' | 'hand_complete' | 'match_complete' | 'idle'

async function boardState(page: Page): Promise<Board> {
  if (await page.getByTestId('match-end').isVisible()) return 'match_complete'
  if (await page.getByTestId('hand-summary').isVisible()) return 'hand_complete'
  if (await page.getByTestId('trump-choose').isVisible()) return 'trump'
  if (await page.getByTestId('passing').isVisible()) return 'passing'
  return 'idle'
}

/**
 * One move dispatched on the DOM: the board re-renders faster than Playwright's stability wait. It
 * covers all three games' phases — Hokm's trump call, Shelem's auction and exchange, Bidel's
 * three-card exchange, then a card. It never begins the next hand: that is the loop's own step, on
 * a state it has just observed.
 */
async function playOneMove(page: Page): Promise<void> {
  await page.evaluate(() => {
    const button = (selector: string): HTMLButtonElement | null =>
      document.querySelector<HTMLButtonElement>(selector)
    const cards = (selector: string): HTMLButtonElement[] => [
      ...document.querySelectorAll<HTMLButtonElement>(selector),
    ]
    const pass = button('[data-testid="auction-pass"]')
    if (pass !== null && !pass.disabled) {
      pass.click()
      return
    }
    const bid = button('[data-testid="auction-bid"]:not([disabled])')
    if (bid !== null) {
      bid.click()
      return
    }
    const confirm = button('[data-testid="discard-confirm"]')
    if (confirm !== null) {
      if (!confirm.disabled) {
        confirm.click()
        return
      }
      const chosen = cards('[data-testid="hand-rail"] .card-button[aria-pressed="true"]').length
      for (const card of cards('[data-testid="hand-rail"] .card-button[aria-pressed="false"]').slice(
        0,
        4 - chosen,
      )) {
        card.click()
      }
      return
    }
    // Bidel's exchange is the same gesture with three cards instead of four.
    const exchange = button('[data-testid="passing-confirm"]')
    if (exchange !== null) {
      if (!exchange.disabled) {
        exchange.click()
        return
      }
      const chosen = cards('[data-testid="hand-rail"] .card-button[aria-pressed="true"]').length
      for (const card of cards('[data-testid="hand-rail"] .card-button[aria-pressed="false"]').slice(
        0,
        3 - chosen,
      )) {
        card.click()
      }
      return
    }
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

/** The menu, with Shelem chosen: this sweep is about Shelem's own surfaces, not the picker. */
async function startShelem(page: Page, locale: 'en' | 'fa'): Promise<void> {
  const fa = locale === 'fa'
  // Reduced motion clears each finished trick at once: this sweep is about violations, not the
  // 740 ms hold (which `match.spec.ts` covers), and sixteen hands of holds would cost minutes.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?think=0#/menu')
  if (fa) await page.getByRole('button', { name: 'فارسی' }).click()
  await page.getByRole('button', { name: fa ? 'شلم' : 'Shelem', exact: true }).click()
  await page.getByRole('button', { name: fa ? 'بازی' : 'Play', exact: true }).click()
  await expect(page.getByTestId('table')).toBeVisible()
}

/**
 * AC-46 for the game Shelem added: every phase of its board is scanned in both locales with the
 * same rule set and the same card-button exclusion as the Hokm sweep, and every control on the new
 * surfaces — the auction ladder, the exchange's two actions, Next hand — is measured from its
 * rendered rects. The exchange's cards are the measured 41 px exception (asserted in
 * `shelem.spec.ts` from their strips), which is why card buttons are excluded here as they are
 * everywhere else.
 */
for (const locale of ['en', 'fa'] as const) {
  test(`every Shelem phase has zero axe violations and full-size controls in ${locale} (AC-46)`, async ({
    page,
  }) => {
    test.setTimeout(240_000)
    await startShelem(page, locale)

    // The auction: whose turn, the best bid, every seat and the exact ladder.
    await expect(page.getByTestId('auction')).toBeVisible()
    await scan(page, `shelem auction (${locale})`)
    await expectTapTargets(page, `shelem auction (${locale})`)
    await expect(page.getByTestId('auction')).toBeInViewport()

    // Bid the top: the bots cannot overbid it, so the exchange opens on us.
    const bid = page.locator('[data-testid="auction-bid"]:not([disabled])').last()
    await expect(bid).toBeVisible({ timeout: 30_000 })
    await bid.click()
    await expect(page.getByTestId('discard')).toBeVisible()
    await scan(page, `shelem exchange (${locale})`)
    await expectTapTargets(page, `shelem exchange (${locale})`)

    for (const index of [0, 1, 2, 3]) {
      await page.getByTestId('hand-rail').locator('.card-button').nth(index).click()
    }
    await page.getByTestId('discard-confirm').click()
    await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')
    await scan(page, `shelem playing (${locale})`)
    await expectTapTargets(page, `shelem playing (${locale})`)

    // The hand's summary: its four rows and the contract line under them.
    expect(await playUntil(page, 'hand_complete', 120_000), 'the hand reaches its summary').toBe(true)
    await scan(page, `shelem summary (${locale})`)
    await expectTapTargets(page, `shelem summary (${locale})`)

    // The pause sheet over a Shelem match, then the rest of the match to its end screen.
    await page.getByTestId('pause').click()
    await expect(page.getByTestId('pause-sheet')).toBeVisible()
    await scan(page, `shelem pause (${locale})`)
    await expectTapTargets(page, `shelem pause (${locale})`)
    await page.getByRole('button', { name: locale === 'fa' ? 'ادامه' : 'Resume' }).click()
    await expect(page.getByTestId('pause-sheet')).toBeHidden()

    expect(await playUntil(page, 'match_complete', 180_000), 'the match reaches its end screen').toBe(
      true,
    )
    await expect(page.getByTestId('match-end')).toBeVisible()
    await scan(page, `shelem match end (${locale})`)
    await expectTapTargets(page, `shelem match end (${locale})`)
  })
}

/** The menu, with Bidel chosen: this sweep is about Bidel's own surfaces, not the picker. */
async function startBidel(page: Page, locale: 'en' | 'fa'): Promise<void> {
  const fa = locale === 'fa'
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?think=0#/menu')
  if (fa) await page.getByRole('button', { name: 'فارسی' }).click()
  await page.getByRole('button', { name: fa ? 'بی‌دل' : 'Bidel', exact: true }).click()
  // A match still in memory gives the menu a second action; this sweep wants a fresh deal.
  const next = page.locator('.menu__secondary')
  if ((await next.count()) > 0) await next.click()
  else await page.getByRole('button', { name: fa ? 'بازی' : 'Play', exact: true }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-game', 'bidel')
}

/**
 * AC-46 for the game Bidel added: the exchange, the play, the four-seat summary and the end screen,
 * in both locales, with the same rule set and the same card-button exclusion as the other sweeps.
 * Bidel's numbers sit on the seats and in the header's penalty label, so the scan sees the whole
 * four-seat board rather than a team pair. A match ends at 100, which takes a dozen hands or so —
 * hence the longer budget.
 */
for (const locale of ['en', 'fa'] as const) {
  test(`every Bidel phase has zero axe violations and full-size controls in ${locale} (AC-46)`, async ({
    page,
  }) => {
    test.setTimeout(600_000)
    await startBidel(page, locale)

    // The exchange: the direction sentence, the count, Undo and Confirm.
    await expect(page.getByTestId('passing')).toBeVisible()
    await scan(page, `bidel passing (${locale})`)
    await expectTapTargets(page, `bidel passing (${locale})`)
    await expect(page.getByTestId('passing')).toBeInViewport()

    // Three cards, Confirm, and the table's three back: the board opens on the play.
    const dealing = Date.now() + 60_000
    while (
      (await page.getByTestId('table').getAttribute('data-phase')) === 'passing' &&
      Date.now() < dealing
    ) {
      await playOneMove(page)
      await page.waitForTimeout(15)
    }
    await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')
    await scan(page, `bidel playing (${locale})`)
    await expectTapTargets(page, `bidel playing (${locale})`)

    // The hand's four-seat summary, then the rest of the match to its end screen.
    expect(await playUntil(page, 'hand_complete', 120_000), 'the hand reaches its summary').toBe(true)
    await scan(page, `bidel summary (${locale})`)
    await expectTapTargets(page, `bidel summary (${locale})`)

    expect(await playUntil(page, 'match_complete', 300_000), 'the match reaches its end screen').toBe(
      true,
    )
    await expect(page.getByTestId('match-end')).toBeVisible()
    await expect(page.getByTestId('bidel-totals')).toBeVisible()
    await scan(page, `bidel match end (${locale})`)
    await expectTapTargets(page, `bidel match end (${locale})`)
  })
}

/** The menu, with Pasur chosen, and a fixed seed so the picker and the deal summary are reached. */
async function startPasur(page: Page, locale: 'en' | 'fa'): Promise<void> {
  const fa = locale === 'fa'
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/__engine', (route) => {
    const request = route.request()
    const original = request.postData()
    if (original !== null) {
      const parsed = JSON.parse(original) as { type?: string; seed?: number | null }
      if (parsed.type === 'start_match') {
        parsed.seed = 20
        return route.continue({ postData: JSON.stringify(parsed) })
      }
    }
    return route.continue()
  })
  await page.goto('/?think=0#/menu')
  if (fa) await page.getByRole('button', { name: 'فارسی' }).click()
  await page.getByRole('button', { name: fa ? 'پاسور' : 'Pasur', exact: true }).click()
  const next = page.locator('.menu__secondary')
  if ((await next.count()) > 0) await next.click()
  else await page.getByRole('button', { name: fa ? 'بازی' : 'Play', exact: true }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-game', 'pasur')
}

/**
 * AC-46 for the game Pasur added: the board, the capture picker, the deal summary and the end
 * screen, in both locales, with the same rule set and the same card-button exclusion as the other
 * sweeps. Seed 20's first-legal-card walk reaches two multi-option captures and both deal ends.
 */
for (const locale of ['en', 'fa'] as const) {
  test(`every Pasur phase has zero axe violations and full-size controls in ${locale} (AC-46)`, async ({
    page,
  }) => {
    test.setTimeout(240_000)
    await startPasur(page, locale)
    await scan(page, `pasur board (${locale})`)
    await expectTapTargets(page, `pasur board (${locale})`)

    let pickerScanned = false
    let summaryScanned = false
    const deadline = Date.now() + 180_000
    while (Date.now() < deadline) {
      if (await page.getByTestId('match-end').isVisible()) break
      if (await page.getByTestId('capture-picker').isVisible()) {
        if (!pickerScanned) {
          await scan(page, `pasur picker (${locale})`)
          await expectTapTargets(page, `pasur picker (${locale})`)
          pickerScanned = true
        }
        await page.evaluate(() => {
          document.querySelector<HTMLButtonElement>('[data-testid="capture-option"]')?.click()
        })
        await page.waitForTimeout(15)
        continue
      }
      if (await page.getByTestId('hand-summary').isVisible()) {
        if (!summaryScanned) {
          await scan(page, `pasur summary (${locale})`)
          await expectTapTargets(page, `pasur summary (${locale})`)
          summaryScanned = true
        }
        await page.evaluate(() => {
          document.querySelector<HTMLButtonElement>('[data-testid="begin-next-deal"]')?.click()
        })
        await page.waitForTimeout(15)
        continue
      }
      const played = await page.evaluate(() => {
        const card = document.querySelector<HTMLButtonElement>(
          '[data-testid="hand-rail"] .card-button[data-legal="true"]',
        )
        if (card === null) return false
        card.click()
        return true
      })
      if (!played) await page.waitForTimeout(15)
    }

    await expect(page.getByTestId('match-end')).toBeVisible({ timeout: 20_000 })
    await scan(page, `pasur match end (${locale})`)
    await expectTapTargets(page, `pasur match end (${locale})`)
    expect(pickerScanned, 'the capture picker was scanned').toBe(true)
    expect(summaryScanned, 'the deal summary was scanned').toBe(true)
  })
}

/**
 * AC-40: a whole Shelem match with no pointer at all — the menu's Play and the game picker, the
 * auction's bid and pass, the four discards and Confirm, every card, the summary's Next hand, and
 * one Pause/Resume round trip inside the modal. The board is played at ?think=0 with reduced
 * motion, so the 740 ms trick holds and the bot pacing do not turn this into a ten-minute walk.
 */
test('a Shelem match runs from deal to match end on the keyboard alone, pause included (AC-40)', async ({
  page,
}) => {
  test.setTimeout(600_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?think=0#/menu')
  await expect(page.getByTestId('menu')).toBeVisible()

  // The menu: Play is the first Tab stop, the game picker two stops below it.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Shelem', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('table')).toBeVisible()

  const tabTo = async (selector: string, presses = 90): Promise<boolean> => {
    const on = async (): Promise<boolean> =>
      page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)
    // A panel that already placed focus (the bid grid, the exchange's first card) needs no Tab:
    // pressing one anyway would walk off the target and back around the whole board.
    if (await on()) return true
    for (let press = 0; press < presses; press += 1) {
      await page.keyboard.press('Tab')
      if (await on()) return true
    }
    return false
  }
  // A DOM query, not a locator: after the last card the board itself is gone, and a locator would
  // wait out its own timeout instead of reporting that.
  const seq = async (): Promise<number> =>
    page.evaluate(() =>
      Number(document.querySelector('[data-testid="table"]')?.getAttribute('data-seq') ?? -1),
    )
  /**
   * Enter on the focused control, then wait for the engine's answer. The panel stays up until the
   * answer arrives, so a second act on the stale view is refused; waiting for the sequence number
   * is what keeps a slow answer from being pressed twice.
   */
  const act = async (): Promise<void> => {
    const before = await seq()
    await page.keyboard.press('Enter')
    // A changed sequence is the engine's answer; the last card of the last hand removes the board
    // itself, which reads as -1 and is just as final.
    if (before !== -1) {
      await expect.poll(async () => (await seq()) !== before, { timeout: 10_000 }).toBe(true)
    }
  }
  /** Whose turn the engine says it is, read through the same bridge the board posts to. */
  const turn = async (): Promise<string> =>
    page.evaluate(async () => {
      const response = await fetch('/__engine', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'view' }),
      })
      const body = (await response.json()) as { view: { state: { current: string } } }
      return body.view.state.current
    })

  let bid = false
  let passed = false
  let discarded = false
  let paused = false
  const deadline = Date.now() + 540_000

  while (Date.now() < deadline) {
    const state = await page.evaluate(() => ({
      end: document.querySelector('[data-testid="match-end"]') !== null,
      summary: document.querySelector('[data-testid="hand-summary"]') !== null,
      discard: document.querySelector('[data-testid="discard"]') !== null,
      auction: document.querySelector('[data-testid="auction"]') !== null,
      legal: document.querySelector('[data-testid="card-button"][data-legal="true"]') !== null,
    }))
    if (state.end) break

    if (state.summary) {
      if (!paused) {
        paused = true
        expect(await tabTo('[data-testid="pause"]'), 'Pause is a Tab stop').toBe(true)
        await page.keyboard.press('Enter')
        await expect(page.getByTestId('pause-sheet')).toBeVisible()
        // The modal keeps focus: six Tabs never leave the sheet.
        for (let press = 0; press < 6; press += 1) {
          await page.keyboard.press('Tab')
          expect(
            await page.evaluate(
              () =>
                document
                  .querySelector('[data-testid="pause-sheet"]')
                  ?.contains(document.activeElement) ?? false,
            ),
            'focus stays inside the pause sheet',
          ).toBe(true)
        }
        await page.keyboard.press('Escape')
        await expect(page.getByTestId('pause-sheet')).toBeHidden()
        continue
      }
      expect(await tabTo('[data-testid="begin-next-hand"]'), 'Next hand is a Tab stop').toBe(true)
      await act()
      await expect(page.getByTestId('hand-summary')).toBeHidden({ timeout: 10_000 })
      continue
    }

    if (state.discard) {
      const chosen = await page
        .locator('[data-testid="hand-rail"] .card-button[aria-pressed="true"]')
        .count()
      if (chosen < 4) {
        expect(
          await tabTo('[data-testid="hand-rail"] .card-button[aria-pressed="false"]'),
          'a card to discard is a Tab stop',
        ).toBe(true)
        await page.keyboard.press('Enter')
      } else {
        expect(await tabTo('[data-testid="discard-confirm"]'), 'Confirm is a Tab stop').toBe(true)
        await act()
        await expect(page.getByTestId('discard')).toBeHidden({ timeout: 10_000 })
        discarded = true
      }
      continue
    }

    if (state.auction) {
      // Read the engine's answer, not the snapshot: a pass can close the auction between the state
      // read above and this line, and a poll for a bid that is gone would sit out its timeout.
      const ready = await page.evaluate(() => {
        const pass = document.querySelector<HTMLButtonElement>('[data-testid="auction-pass"]')
        return {
          pass: pass !== null && !pass.disabled,
          bid:
            document.querySelector<HTMLButtonElement>('[data-testid="auction-bid"]:not([disabled])') !==
            null,
        }
      })
      if (!ready.pass && !ready.bid) {
        // A bot's turn: the ladder is disabled until the engine hands it back.
        await page.waitForTimeout(25)
        continue
      }
      if (!bid && ready.bid) {
        // Win the first auction at the top: the exchange is part of the keyboard claim, and no
        // later bid can overbid 165. The panel focused the first rung, so the top is a Tab away.
        if (!(await tabTo('[data-testid="auction-bid"]:last-child', 40))) {
          if ((await turn()) === 'south') throw new Error('the top bid is not a Tab stop')
          continue
        }
        await act()
        bid = true
        continue
      }
      if (ready.pass) {
        // Pass is the one control the panel does not focus for us.
        if (!(await tabTo('[data-testid="auction-pass"]', 30))) {
          if ((await turn()) === 'south') throw new Error('Pass is not a Tab stop')
          continue
        }
        const live = await page.evaluate(() => {
          const pass = document.querySelector<HTMLButtonElement>('[data-testid="auction-pass"]')
          return pass !== null && !pass.disabled && document.activeElement === pass
        })
        if (!live) continue
        await act()
        passed = true
        continue
      }
      // Our turn with Pass forbidden (the forced opening): the panel has focused the first bid.
      const focused = await page.evaluate(
        () => document.activeElement?.matches('[data-testid="auction-bid"]') ?? false,
      )
      if (!focused) {
        await page.waitForTimeout(25)
        continue
      }
      await act()
      bid = true
      continue
    }

    if (state.legal) {
      // The trick can end mid-Tab (the fourth bot card clears it), which is a state change, not a
      // missing Tab stop: only a legal card on our own turn is a failure.
      if (!(await tabTo('[data-testid="card-button"][data-legal="true"]'))) {
        if ((await turn()) === 'south') throw new Error('a legal card is not a Tab stop')
        continue
      }
      await act()
      continue
    }

    await page.waitForTimeout(25)
  }

  await expect(page.getByTestId('match-end')).toBeVisible({ timeout: 20_000 })
  expect({ bid, passed, discarded, paused }, 'every new phase was driven by keys').toEqual({
    bid: true,
    passed: true,
    discarded: true,
    paused: true,
  })
  expect(await tabTo('[data-testid="play-again"]', 60), 'the end screen is a keyboard stop').toBe(true)
})
