import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

// Shelem owns `/__engine3` so this file's matches never reset the serial specs' matches (plan D6).
type WithEngineUrls = Page & { __engineUrls?: string[] }

test.beforeEach(async ({ page }) => {
  const urls: string[] = ((page as WithEngineUrls).__engineUrls = [])
  await page.route('**/__engine', (route) => {
    const url = route.request().url().replace('/__engine', '/__engine3')
    urls.push(url)
    return route.continue({ url })
  })
})

// ?think=0 skips the bot presentation delay, as in the other specs.
const MENU = '/?think=0#/menu'
const TAP_MIN = 44

const playButton = (page: Page) => page.getByRole('button', { name: 'Play' })
const resumeButton = (page: Page) => page.getByRole('button', { name: 'Resume match' })
const shelemOption = (page: Page) => page.getByRole('button', { name: 'Shelem', exact: true })
const hokmOption = (page: Page) => page.getByRole('button', { name: 'Hokm', exact: true })

/** Starts the selected game from the menu and waits for its board. */
async function startMatch(page: Page, game: 'Hokm' | 'Shelem'): Promise<void> {
  await page.getByRole('button', { name: game, exact: true }).click()
  await playButton(page).click()
  await expect(page.getByTestId('table')).toBeVisible()
}

/** One fixture-backed view, as the app sees it: the auction's own answers, never re-derived here. */
interface WireSeatBid {
  amount: number
  seat: string
}

interface WireAuction {
  high: WireSeatBid | null
  bids: (number | null)[]
  passed: boolean[]
  legal_bids: number[]
  may_pass: boolean
  declarer: string | null
}

interface WireView {
  seq: number
  phase: string
  current: string
  auction: WireAuction | null
  your_hand: unknown[]
}

/** The engine's own view of the match, read through the same bridge the app posts to. */
async function engineView(page: Page): Promise<WireView> {
  return page.evaluate(async () => {
    const response = await fetch('/__engine', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'view' }),
    })
    const body = (await response.json()) as { view: WireView }
    return body.view
  })
}

/** Waits until the auction is on the human's turn, then hands back that view. */
async function ourAuctionTurn(page: Page): Promise<WireView> {
  await expect
    .poll(async () => {
      const view = await engineView(page)
      return view.phase === 'auction' && view.current === 'south' ? 'ours' : view.phase
    }, { timeout: 30_000 })
    .toBe('ours')
  return engineView(page)
}

async function boardState(page: Page): Promise<{ seq: string | null; phase: string | null }> {
  const board = page.getByTestId('table')
  return {
    seq: await board.getAttribute('data-seq'),
    phase: await board.getAttribute('data-phase'),
  }
}

test('the menu offers both games at full size and marks Hokm on a fresh profile', async ({
  page,
}) => {
  await page.goto(MENU)
  const group = page.getByRole('group', { name: 'Game' })
  await expect(group).toBeVisible()
  await expect(hokmOption(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(shelemOption(page)).toHaveAttribute('aria-pressed', 'false')

  for (const option of [hokmOption(page), shelemOption(page)]) {
    const box = await option.boundingBox()
    expect(box?.width ?? 0, 'game option width').toBeGreaterThanOrEqual(TAP_MIN)
    expect(box?.height ?? 0, 'game option height').toBeGreaterThanOrEqual(TAP_MIN)
  }

  // Reachable without a pointer: Tab lands on the option and Enter chooses it.
  await page.getByRole('button', { name: 'Help' }).focus()
  let reached = false
  for (let press = 0; press < 12; press += 1) {
    await page.keyboard.press('Shift+Tab')
    if (await shelemOption(page).evaluate((element) => element === document.activeElement)) {
      reached = true
      break
    }
  }
  expect(reached, 'Tab reaches the Shelem option').toBe(true)
  await page.keyboard.press('Enter')
  await expect(shelemOption(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(hokmOption(page)).toHaveAttribute('aria-pressed', 'false')
})

test('choosing a game sends no engine request at all', async ({ page }) => {
  await page.goto(MENU)
  const before = ((page as WithEngineUrls).__engineUrls ?? []).length
  await shelemOption(page).click()
  await hokmOption(page).click()
  await expect(shelemOption(page)).toHaveAttribute('aria-pressed', 'false')
  expect(((page as WithEngineUrls).__engineUrls ?? []).length, 'no engine call').toBe(before)
})

test('a played Shelem match is the game marked after a relaunch', async ({ page, browser }) => {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'auction')
  const state = await page.context().storageState()

  // A relaunch: a fresh context that keeps only what the app persisted.
  const relaunched = await browser.newContext({ storageState: state })
  const fresh = await relaunched.newPage()
  await fresh.goto(MENU)
  await expect(shelemOption(fresh)).toHaveAttribute('aria-pressed', 'true')
  await expect(hokmOption(fresh)).toHaveAttribute('aria-pressed', 'false')
  await relaunched.close()
})

test('switching the game in the menu leaves a live Shelem match untouched (AC-4)', async ({
  page,
}) => {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  // Pause on the human's own turn: no bot decision is in flight, so the state this test compares
  // against is one the bots cannot move on their own while the player is in the menu.
  await ourAuctionTurn(page)
  const started = await boardState(page)
  expect(started.phase).toBe('auction')

  // Leave the board through the pause sheet, choose Hokm, and come back through Resume.
  await page.getByTestId('pause').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByTestId('menu')).toBeVisible()
  await shelemOption(page).click()
  await hokmOption(page).click()
  await expect(hokmOption(page)).toHaveAttribute('aria-pressed', 'true')

  await resumeButton(page).click()
  await expect(page.getByTestId('table')).toBeVisible()
  expect(await boardState(page)).toEqual(started)
})

test('New match after choosing Hokm starts a fresh Hokm match at 0–0, hand 1 (AC-1–3)', async ({
  page,
}) => {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')

  await page.getByTestId('pause').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Menu' }).click()
  await shelemOption(page).click()
  await hokmOption(page).click()
  await expect(shelemOption(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(hokmOption(page)).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'New match' }).click()

  const board = page.getByTestId('table')
  // A fresh Hokm match is at its trump call — or already past it, when a bot won the deal and the
  // ?think=0 hook let it call at once. What must not happen is the Shelem auction.
  await expect(board).toHaveAttribute('data-phase', /trump_call|playing/)
  await expect(page.getByTestId('scoreboard')).toHaveText('0\u2009\u2013\u20090')
  await expect(page.getByTestId('table-header')).toContainText('Hand 1')
})

// --- T7: the auction ------------------------------------------------------------------------

test('the auction shows the turn, the best bid and every seat, and offers exactly the legal bids', async ({
  page,
}) => {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  await expect(page.getByTestId('auction')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'auction')

  const view = await ourAuctionTurn(page)
  const auction = view.auction
  if (auction === null) throw new Error('an auction view is required in the auction')

  await expect(page.getByTestId('auction-turn')).toHaveText('Your turn to bid')
  // The best bid and its holder, or the fact that nobody has bid, in words.
  const best = auction.high
  await expect(page.getByTestId('auction-best')).toContainText(
    best === null ? 'No bid yet' : String(best.amount),
  )

  // Each seat's own last action: a value, the word for a pass, or a dash while it has not acted.
  const seats = page.getByTestId('auction-seats').getByRole('listitem')
  await expect(seats).toHaveCount(4)
  for (const [index, seat] of ['south', 'east', 'north', 'west'].entries()) {
    const row = seats.nth(index)
    const expected = auction.passed[index]
      ? 'Passed'
      : auction.bids[index] === null
        ? '—'
        : String(auction.bids[index])
    await expect(row, `seat ${seat}`).toContainText(expected)
  }

  // The offered values are the engine's complete legal set, in order, and Pass is offered only
  // when the engine allows it — the panel never derives a rule of its own.
  const offered = await page
    .getByTestId('auction-bid')
    .evaluateAll((buttons) => buttons.map((button) => Number(button.getAttribute('data-amount'))))
  expect(offered).toEqual(auction.legal_bids)
  await expect(page.getByTestId('auction-pass')).toHaveAttribute(
    'data-available',
    String(auction.may_pass),
  )
  if (auction.may_pass) {
    await expect(page.getByTestId('auction-pass')).toBeEnabled()
    await expect(page.getByTestId('auction-forced')).toHaveCount(0)
  } else {
    // The forced opener: a disabled Pass that is described by the sentence explaining why.
    await expect(page.getByTestId('auction-forced')).toBeVisible()
    await expect(page.getByTestId('auction-pass')).toBeDisabled()
    await expect(page.getByTestId('auction-pass')).toHaveAccessibleDescription(/must open at 100/)
  }

  // Every bid is a full-size target, readable without colour.
  for (const button of await page.getByTestId('auction-bid').all()) {
    const box = await button.boundingBox()
    expect(box?.height ?? 0, 'bid target height').toBeGreaterThanOrEqual(TAP_MIN)
  }
})

test('a bid is one keyboard tap, and the engine takes it (AC-8, AC-9, AC-14)', async ({ page }) => {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  const before = await ourAuctionTurn(page)
  const legal = before.auction?.legal_bids ?? []
  expect(legal.length, 'the panel always offers at least one value').toBeGreaterThan(0)

  // AC-14: focus enters the panel on the human's turn, so a keyboard player bids without hunting.
  const first = page.getByTestId('auction-bid').first()
  await expect(first).toBeFocused()
  const amount = Number(await first.getAttribute('data-amount'))
  expect(amount).toBe(legal[0])

  await page.keyboard.press('Enter')
  await expect.poll(async () => (await engineView(page)).seq).toBe(before.seq + 1)
  const after = await engineView(page)
  expect(after.auction?.bids[0], 'the engine recorded the bid').toBe(amount)
  expect(after.auction?.high?.amount).toBe(amount)
})

test('bidding the top closes the auction on the human and opens the discard', async ({ page }) => {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  const view = await ourAuctionTurn(page)
  const top = view.auction?.legal_bids.at(-1)
  if (top === undefined) throw new Error('the auction offers a top value')

  await page.getByTestId('auction-bid').last().click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'discard')
  const after = await engineView(page)
  expect(after.auction?.declarer).toBe('south')
  expect(after.auction?.high?.amount).toBe(top)
})

test('a bot bid arrives after the engine think time, never instantly (AC-32)', async ({ page }) => {
  // Real pacing: this is the one test that must not use ?think=0.
  await page.goto('/#/menu')
  await startMatch(page, 'Shelem')
  const before = await ourAuctionTurn(page)
  const bid = page.getByTestId('auction-bid').first()
  await expect(bid).toBeFocused()

  const started = Date.now()
  await bid.click()
  // Our own bid is the first step; the bot's answer is the next one, and that is what the engine's
  // think time paces.
  await expect.poll(async () => (await engineView(page)).seq).toBeGreaterThan(before.seq + 1)
  const elapsed = Date.now() - started
  console.log('a bot answered a bid after', elapsed, 'ms')
  expect(elapsed, 'the bot does not move instantly').toBeGreaterThanOrEqual(300)
  expect(elapsed, 'the bot does not stall the auction').toBeLessThan(3_000)
})

test('the auction fits a 360×640 phone with the cards, the seats and the score (AC-36)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  await ourAuctionTurn(page)

  const fit = await page.evaluate(() => ({
    scrollHeight: document.scrollingElement?.scrollHeight ?? 0,
    innerHeight: window.innerHeight,
    cards: document.querySelectorAll('[data-testid="hand-rail"] .card-face').length,
  }))
  expect(fit.scrollHeight, 'the board does not scroll').toBeLessThanOrEqual(fit.innerHeight)
  expect(fit.cards, 'all twelve cards are in the hand').toBe(12)
  await expect(page.getByTestId('scoreboard')).toBeInViewport()
  for (const seat of ['south', 'east', 'north', 'west']) {
    await expect(page.locator(`[data-testid="seat-${seat}"]`)).toBeInViewport()
  }
  await expect(page.getByTestId('auction')).toBeInViewport()
  await page.screenshot({ path: 'e2e/__screenshots__/auction-360x640.png' })
})

test('switching language mid-auction translates every label and keeps the auction (AC-37)', async ({
  page,
}) => {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  const before = await ourAuctionTurn(page)
  await expect(page.getByTestId('auction-turn')).toHaveText('Your turn to bid')
  const englishBid = await page.getByTestId('auction-bid').first().textContent()

  await page.getByTestId('pause').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'فارسی' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await sheet.getByRole('button', { name: 'ادامه' }).click()
  await expect(sheet).toBeHidden()

  await expect(page.getByTestId('auction')).toContainText('مزایده')
  await expect(page.getByTestId('auction-turn')).toHaveText('نوبت شما برای اعلام')
  await expect(page.getByTestId('auction-pass')).toHaveText('گذشت')
  // Persian digits on the ladder, and the same value underneath.
  const persianBid = await page.getByTestId('auction-bid').first().textContent()
  expect(persianBid).not.toBe(englishBid)
  expect(persianBid).toMatch(/[۰-۹]/)
  expect(Number(await page.getByTestId('auction-bid').first().getAttribute('data-amount'))).toBe(
    Number(before.auction?.legal_bids[0]),
  )

  // Resume is the same auction, not a new one.
  const after = await engineView(page)
  expect(after.seq).toBe(before.seq)
  expect(after.phase).toBe('auction')
  await page.screenshot({ path: 'e2e/__screenshots__/auction-fa.png' })
})

test('the auction has no WCAG 2.2 AA violation in either language (AC-46)', async ({ page }) => {
  // WCAG 2.2 A/AA is the conformance target; the card buttons keep the shipped
  // `label-content-name-mismatch` exclusion (a glyph face cannot satisfy it). T11 owns the sweep
  // over every Shelem surface; this keeps the auction honest from the day it ships.
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

  const violations = async (): Promise<string[]> => {
    const pageResults = await new AxeBuilder({ page })
      .withTags(tags)
      .exclude('.card-button')
      .analyze()
    const cardResults = await new AxeBuilder({ page })
      .withTags(tags)
      .include('.card-button')
      .disableRules(['label-content-name-mismatch'])
      .analyze()
    return [...pageResults.violations, ...cardResults.violations].map(
      (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    )
  }

  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  await ourAuctionTurn(page)
  expect(await violations(), 'auction, en').toEqual([])

  await page.getByTestId('pause').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'فارسی' }).click()
  await sheet.getByRole('button', { name: 'ادامه' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByTestId('auction')).toContainText('مزایده')
  expect(await violations(), 'auction, fa').toEqual([])
})
