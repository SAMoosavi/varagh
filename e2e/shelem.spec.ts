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

interface WireShelemHand {
  declarer: string
  bid: number
  card_points: number[]
  trick_points: number[]
  made: boolean
  slam: boolean
}

interface WireState {
  phase: string
  current: string
  target: number
  scores: number[]
  hand_no: number
  tricks_won: number[]
  winner: string | null
  auction: WireAuction | null
  your_hand: unknown[]
  hand_counts: number[]
  last_hand: {
    tricks: number[]
    points: number[]
    shelem: WireShelemHand
  } | null
}

interface WireView extends WireState {
  seq: number
}

/** The engine's own view of the match, read through the same bridge the app posts to. */
async function engineView(page: Page): Promise<WireView> {
  return page.evaluate(async () => {
    const response = await fetch('/__engine', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'view' }),
    })
    const body = (await response.json()) as { view: { seq: number; state: WireState } }
    return { seq: body.view.seq, ...body.view.state }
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
  test.setTimeout(120_000)
  // Real pacing: this is the one test that must not use ?think=0.
  let elapsed: number | null = null
  for (let attempt = 0; attempt < 6 && elapsed === null; attempt += 1) {
    // The engine keeps a match across reloads, so a retry starts a new one from the secondary slot.
    await page.goto('/#/menu')
    await page.getByRole('button', { name: 'Shelem', exact: true }).click()
    const next = page.locator('.menu__secondary')
    if ((await next.count()) > 0) await next.click()
    else await playButton(page).click()
    await expect(page.getByTestId('table')).toBeVisible()
    const before = await ourAuctionTurn(page)
    // The forced opening (three passes before us) is the one bid that closes the auction at once,
    // so there is no bot move to time; a free turn always leaves three seats to answer.
    if (before.auction?.may_pass !== true) continue
    const bid = page.getByTestId('auction-bid').first()
    await expect(bid).toBeFocused()

    const started = Date.now()
    await bid.click()
    // Our own bid is the first step; the bot's answer is the next one, and that is what the engine's
    // think time paces.
    while (Date.now() - started < 10_000) {
      const view = await engineView(page)
      if (view.phase !== 'auction') break
      if (view.seq > before.seq + 1) {
        elapsed = Date.now() - started
        break
      }
      await page.waitForTimeout(25)
    }
  }

  expect(elapsed, 'a bot answered one of the auctions').not.toBeNull()
  expect(elapsed ?? 0, 'the bot does not move instantly').toBeGreaterThanOrEqual(300)
  // The engine's own beat is 0.35–1.5 s; the wider bound holds on a loaded CI box while still
  // failing a stalled auction.
  expect(elapsed ?? 0, 'the bot does not stall the auction').toBeLessThan(6_000)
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

  await expect(page.getByTestId('auction')).toContainText('حراج')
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

/**
 * WCAG 2.2 A/AA is the conformance target; the card buttons keep the shipped
 * `label-content-name-mismatch` exclusion (a glyph face cannot satisfy it). T11 owns the sweep over
 * every Shelem surface; this keeps each surface honest from the day it ships.
 */
async function wcagViolations(page: Page): Promise<string[]> {
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
  const pageResults = await new AxeBuilder({ page }).withTags(tags).exclude('.card-button').analyze()
  const cardResults = await new AxeBuilder({ page })
    .withTags(tags)
    .include('.card-button')
    .disableRules(['label-content-name-mismatch'])
    .analyze()
  return [...pageResults.violations, ...cardResults.violations].map(
    (violation) =>
      `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  )
}

test('the auction has no WCAG 2.2 AA violation in either language (AC-46)', async ({ page }) => {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  await ourAuctionTurn(page)
  expect(await wcagViolations(page), 'auction, en').toEqual([])

  await page.getByTestId('pause').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'فارسی' }).click()
  await sheet.getByRole('button', { name: 'ادامه' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByTestId('auction')).toContainText('حراج')
  expect(await wcagViolations(page), 'auction, fa').toEqual([])
})

test('the exchange has no WCAG 2.2 AA violation in either language (AC-46)', async ({ page }) => {
  await startExchange(page)
  await page.getByTestId('hand-rail').locator('.card-button').nth(0).click()
  expect(await wcagViolations(page), 'exchange, en').toEqual([])

  await page.getByTestId('pause').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'فارسی' }).click()
  await sheet.getByRole('button', { name: 'ادامه' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByTestId('discard')).toContainText('دور بریزید')
  expect(await wcagViolations(page), 'exchange, fa').toEqual([])
})

// --- T8: the widow exchange, the discard and the trump pill ---------------------------------

/** Wins the auction with the human at 165, which opens the exchange on the human's own turn. */
async function startExchange(page: Page): Promise<void> {
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  await ourAuctionTurn(page)
  await page.getByTestId('auction-bid').last().click()
  await expect(page.getByTestId('discard')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'discard')
}

/** Every card button's rendered rect, in DOM order. */
async function cardBoxes(
  page: Page,
): Promise<{ x: number; y: number; width: number; height: number }[]> {
  return page
    .getByTestId('hand-rail')
    .locator('.card-button')
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect()
        return { x: rect.x, y: Math.round(rect.y), width: rect.width, height: rect.height }
      }),
    )
}

test('the exchange shows sixteen cards in two fully exposed rows of eight (AC-7, AC-36)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await startExchange(page)

  // Out of the way, and past the 120 ms hover transition: a card still lifting reads as a third row.
  await page.mouse.move(0, 0)
  await page.waitForTimeout(200)
  const boxes = await cardBoxes(page)
  expect(boxes.length, 'the declarer holds the widow as well').toBe(16)

  const rows = [...new Set(boxes.map((box) => box.y))].sort((a, b) => a - b)
  expect(rows.length, 'two rows, not one clipped fan').toBe(2)
  for (const row of rows) {
    const cards = boxes.filter((box) => box.y === row).sort((a, b) => a.x - b.x)
    expect(cards.length, 'eight per row').toBe(8)
    for (const [index, card] of cards.slice(0, -1).entries()) {
      const next = cards[index + 1]
      if (next === undefined) continue
      expect(
        next.x,
        `card ${index + 1} of the row is fully exposed, not buried under its neighbour`,
      ).toBeGreaterThanOrEqual(card.x + card.width - 0.5)
    }
    for (const card of cards) expect(card.width, 'a readable card').toBeGreaterThanOrEqual(24)
    for (const card of cards) {
      expect(
        card.y + card.height,
        'the last row is not clipped by the board edge',
      ).toBeLessThanOrEqual(640)
    }
  }

  const fit = await page.evaluate(() => ({
    scrollHeight: document.scrollingElement?.scrollHeight ?? 0,
    innerHeight: window.innerHeight,
  }))
  expect(fit.scrollHeight, 'the board does not scroll').toBeLessThanOrEqual(fit.innerHeight)
  await page.screenshot({ path: 'e2e/__screenshots__/discard-360x640.png' })
})

test('exactly four are discarded: undo clears, five cannot confirm, no card comes back (AC-6, AC-16)', async ({
  page,
}) => {
  await startExchange(page)
  const cards = page.getByTestId('hand-rail').locator('.card-button')
  const labels = await cards.evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('aria-label') ?? ''),
  )
  expect(labels.length).toBe(16)

  await cards.nth(0).click()
  await cards.nth(1).click()
  await cards.nth(2).click()
  await expect(page.getByTestId('discard-count')).toHaveText('3 of 4 selected')
  await expect(page.getByTestId('discard-confirm')).toBeDisabled()

  await page.getByTestId('discard-undo').click()
  await expect(page.getByTestId('discard-count')).toHaveText('0 of 4 selected')
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'false')

  for (const index of [0, 1, 2, 3, 4]) await cards.nth(index).click()
  await expect(page.getByTestId('discard-count')).toHaveText('5 of 4 selected')
  await expect(page.getByTestId('discard-confirm')).toBeDisabled()

  await cards.nth(4).click()
  await expect(page.getByTestId('discard-count')).toHaveText('4 of 4 selected')
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('discard-confirm')).toBeEnabled()
  await page.screenshot({ path: 'e2e/__screenshots__/discard-selected.png' })

  await page.getByTestId('discard-confirm').click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')
  await expect(cards).toHaveCount(12)

  // The four discarded labels are gone from every card surface and from the page's own text: no
  // face-down card is ever named again, in either language or in the accessibility tree.
  const after = await cards.evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('aria-label') ?? ''),
  )
  const pageText = await page.locator('body').innerText()
  for (const label of labels.slice(0, 4)) {
    expect(after, `the discarded ${label} is not in the hand`).not.toContain(label)
    expect(pageText, `the discarded ${label} is not on the board`).not.toContain(label)
  }
})

test('the discard is the declarer team’s first trick, and trump waits for the first lead (AC-17, AC-18)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await startExchange(page)

  // Trump is unset during the exchange, said in words and shown as a dashed shape.
  await expect(page.getByTestId('trump-pill')).toContainText('Trump not set')

  for (const index of [0, 1, 2, 3]) {
    await page.getByTestId('hand-rail').locator('.card-button').nth(index).click()
  }
  await page.getByTestId('discard-confirm').click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')

  // Before a single card is played: one trick and the discarded points are already ours.
  await expect(page.getByTestId('seat-south').locator('.seat__tricks')).toHaveText('1')
  await expect(page.getByTestId('seat-east').locator('.seat__tricks')).toHaveText('0')
  await expect(page.getByTestId('trump-pill')).toContainText('Trump not set')

  // The declarer leads: that card's suit becomes trump and is named from then on. The fan overlaps,
  // so the tap lands on the exposed strip of the first card, where a thumb would land.
  await page
    .locator('.card-button[data-legal="true"]')
    .first()
    .click({ position: { x: 8, y: 24 } })
  await expect(page.getByTestId('trump-pill')).not.toContainText('Trump not set')
  await expect(page.getByTestId('trump-pill')).toContainText(/Clubs|Diamonds|Hearts|Spades/)
  await page.screenshot({ path: 'e2e/__screenshots__/trump-set.png' })
})

test('a bot declaring runs the pickup, the discard and the lead with no human tap (AC-19)', async ({
  page,
}) => {
  test.setTimeout(120_000)
  let declared = false

  // We pass at every opportunity, so the only hand a human can win is the forced opening; try a
  // few deals until a bot holds the contract.
  for (let attempt = 0; attempt < 6 && !declared; attempt += 1) {
    await page.goto(MENU)
    await startMatch(page, 'Shelem')

    for (let step = 0; step < 60; step += 1) {
      const view = await engineView(page)
      if (view.phase !== 'auction') break
      if (view.current !== 'south') {
        await page.waitForTimeout(100)
        continue
      }
      const pass = page.getByTestId('auction-pass')
      // The forced opener is the one bid the rules do not let us pass.
      if (await pass.isEnabled()) await pass.click()
      else await page.getByTestId('auction-bid').first().click()
      await page.waitForTimeout(100)
    }

    const closed = await engineView(page)
    declared = closed.auction?.declarer !== null && closed.auction?.declarer !== 'south'
  }

  expect(declared, 'a bot won one of the auctions').toBe(true)

  // No tap from us: the exchange and the first lead are the engine's and the bots' own.
  await expect
    .poll(async () => (await engineView(page)).phase, { timeout: 30_000 })
    .toBe('playing')
  const playing = await engineView(page)
  expect(playing.hand_counts.every((count: number) => count <= 12), 'the discard left 12 cards').toBe(
    true,
  )
  expect(playing.auction?.declarer).not.toBe('south')
})

// CLS by its own definition excludes a shift within 500 ms of an input, and the confirm is one.
// The laid-out board does reflow once the panel closes and sixteen become twelve; what the metric
// asks (and AC-7 with it) is that no *unexpected* shift lands on the reader. Both numbers are
// reported below, and only the standard one is asserted.
test('the exchange shifts the layout by less than 0.01 (AC-7)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await startExchange(page)

  await page.evaluate(() => {
    const store = window as Window & { __cls?: number; __raw?: number }
    store.__cls = 0
    store.__raw = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean }
        store.__raw = (store.__raw ?? 0) + shift.value
        if (!shift.hadRecentInput) store.__cls = (store.__cls ?? 0) + shift.value
      }
    }).observe({ type: 'layout-shift', buffered: false })
  })

  for (const index of [0, 1, 2, 3]) {
    await page.getByTestId('hand-rail').locator('.card-button').nth(index).click()
  }
  await page.getByTestId('discard-confirm').click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')
  await expect(page.getByTestId('hand-rail').locator('.card-button')).toHaveCount(12)

  const cls = await page.evaluate(
    () => (window as Window & { __cls?: number }).__cls ?? 0,
  )
  const raw = await page.evaluate(() => (window as Window & { __raw?: number }).__raw ?? 0)
  console.log('layout shift across the exchange:', cls, '| reflow after the confirm tap:', raw)
  expect(cls, 'sixteen cards become twelve without moving the board').toBeLessThanOrEqual(0.01)
})

/** The header's contract line as a player reads it, whitespace collapsed for comparison. */
async function contractLine(page: Page): Promise<string> {
  return (await page.getByTestId('contract-line').innerText()).replace(/\s+/g, ' ').trim()
}

/** The two numbers a bidi-island pair renders: "8 – 5" in either locale. */
async function pairOf(page: Page, testId: string): Promise<number[]> {
  const text = await page.getByTestId(testId).innerText()
  return (text.match(/\d+/g) ?? []).map(Number)
}

/**
 * One move of a Shelem hand on the DOM, in the order the phases appear: the auction's pass or bid,
 * the exchange's four cards and confirm, the next hand, then a legal card. The board re-renders
 * faster than Playwright's stability wait, which is why the match walk cannot use `.click()`.
 */
async function playShelemMove(page: Page): Promise<void> {
  await page.evaluate(() => {
    const find = (selector: string): HTMLButtonElement | null =>
      document.querySelector<HTMLButtonElement>(selector)
    const pass = find('[data-testid="auction-pass"]')
    if (pass !== null && !pass.disabled) {
      pass.click()
      return
    }
    const bid = find('[data-testid="auction-bid"]:not([disabled])')
    if (bid !== null) {
      bid.click()
      return
    }
    const confirm = find('[data-testid="discard-confirm"]')
    if (confirm !== null) {
      if (!confirm.disabled) {
        confirm.click()
        return
      }
      const cards = (selector: string): HTMLButtonElement[] => [
        ...document.querySelectorAll<HTMLButtonElement>(selector),
      ]
      const chosen = cards('[data-testid="hand-rail"] .card-button[aria-pressed="true"]').length
      for (const card of cards('[data-testid="hand-rail"] .card-button[aria-pressed="false"]').slice(
        0,
        4 - chosen,
      )) {
        card.click()
      }
      return
    }
    ;[...document.querySelectorAll<HTMLButtonElement>('[data-testid="card-button"][data-legal="true"]')]
      .at(-1)
      ?.click()
  })
}

/**
 * One finished hand's numbers, checked against the view that produced them (AC-25): the rows are
 * the engine's own halves, five a trick and a hundred card points add up to 165, the award follows
 * the contract (a made bid scores what it made, a failed one nothing, a slam 330), and the scoreboard
 * gained exactly the award.
 */
async function expectSummary(page: Page, view: WireView, previous: number[]): Promise<void> {
  const hand = view.last_hand
  if (hand === null || hand.shelem === null) throw new Error('a Shelem hand summary')
  const shelem = hand.shelem

  const rows = await page
    .getByTestId('hand-summary-rows')
    .locator('dd')
    .evaluateAll((cells) => cells.map((cell) => ((cell.textContent ?? '').match(/\d+/g) ?? []).map(Number)))
  expect(rows, 'tricks, card points, trick points, hand score').toEqual([
    hand.tricks,
    shelem.card_points,
    shelem.trick_points,
    hand.points,
  ])

  const tricks = rows[0] as number[]
  const cards = rows[1] as number[]
  const trickPoints = rows[2] as number[]
  for (const team of [0, 1]) {
    expect(trickPoints[team], 'five points a trick, the discard included').toBe(5 * (tricks[team] ?? 0))
  }
  expect((cards[0] ?? 0) + (cards[1] ?? 0), 'a hundred card points in the deck').toBe(100)
  const raw = [0, 1].map((team) => (cards[team] ?? 0) + (trickPoints[team] ?? 0))
  const declarerTeam = shelem.declarer === 'south' || shelem.declarer === 'north' ? 0 : 1

  if (shelem.slam) {
    expect(hand.points, 'a slam pays 330–0 (AC-23)').toEqual(declarerTeam === 0 ? [330, 0] : [0, 330])
  } else {
    expect((raw[0] ?? 0) + (raw[1] ?? 0), 'the hand is 165 points').toBe(165)
    expect(hand.points[1 - declarerTeam], 'the opponents keep their raw').toBe(raw[1 - declarerTeam])
    expect(
      hand.points[declarerTeam],
      shelem.made ? 'a made bid scores what it made' : 'a failed bid scores nothing',
    ).toBe(shelem.made ? raw[declarerTeam] : 0)
    expect(shelem.made, 'the bid is a floor, never a bonus').toBe((raw[declarerTeam] ?? 0) >= shelem.bid)
  }

  const contract = await page.getByTestId('summary-contract').innerText()
  expect(contract, 'the summary names the contract').toContain(String(shelem.bid))
  expect(contract, 'and its result in words, never a colour').toContain(shelem.made ? 'Made' : 'Failed')
  const names: Record<string, string> = {
    south: 'You',
    north: 'Partner',
    east: 'Parisa',
    west: 'Arash',
  }
  expect(contract, 'and names the declarer').toContain(names[shelem.declarer] ?? shelem.declarer)

  expect(await pairOf(page, 'scoreboard'), 'the scoreboard already holds the award').toEqual(view.scores)
  expect(
    view.scores.map((score, team) => score - (previous[team] ?? 0)),
    'the scoreboard gained the hand score',
  ).toEqual(hand.points)
}

/** Plays the current hand to its summary. */
async function playOneHand(page: Page): Promise<WireView> {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    const view = await engineView(page)
    if (view.phase === 'hand_complete') {
      await expect(page.getByTestId('hand-summary')).toBeVisible({ timeout: 10_000 })
      return view
    }
    if (view.phase === 'match_complete') return view
    await playShelemMove(page)
    await page.waitForTimeout(15)
  }
  throw new Error('the hand did not end within 90 s')
}

async function nextHand(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('[data-testid="begin-next-hand"]')?.click()
  })
  // One click, never two: the summary is gone before the next call can tap it again.
  await expect.poll(async () => (await engineView(page)).phase, { timeout: 10_000 }).not.toBe('hand_complete')
}

test('the header names the contract for the whole hand (AC-24)', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  await ourAuctionTurn(page)

  // Before the auction closes there is no contract to name, and the header does not invent one.
  await expect(page.getByTestId('contract-line')).toHaveCount(0)

  await page.getByTestId('auction-bid').last().click()
  await expect(page.getByTestId('discard')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'discard')
  const view = await engineView(page)
  for (const index of [0, 1, 2, 3]) {
    await page.getByTestId('hand-rail').locator('.card-button').nth(index).click()
  }
  await page.getByTestId('discard-confirm').click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')

  const bid = view.auction?.high?.amount ?? 0
  // `contractLine` collapses whitespace, thin spaces included, so the pair reads with plain ones.
  const pair = (values: number[]): string => `${values[0]} – ${values[1]}`
  expect(await contractLine(page), 'declarer, bid and the tricks').toBe(
    `You Bid ${bid} Tricks ${pair([1, 0])}`,
  )

  // Late in the hand the contract is still on the header, with the running tricks beside it.
  const tricksPlayed = (view: WireView): number => view.tricks_won.reduce((a, b) => a + b, 0)
  const deadline = Date.now() + 60_000
  let late = await engineView(page)
  while (Date.now() < deadline && tricksPlayed(late) < 6) {
    await playShelemMove(page)
    await page.waitForTimeout(15)
    late = await engineView(page)
  }
  expect(tricksPlayed(late), 'six tricks played').toBeGreaterThanOrEqual(6)
  expect(await contractLine(page), 'the same contract, later').toBe(
    `You Bid ${bid} Tricks ${pair(late.tricks_won)}`,
  )
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    'the second header line fits a 360 phone',
  ).toBeLessThanOrEqual(1)
  await page.screenshot({ path: 'e2e/__screenshots__/shelem-contract-header.png' })
})

test('the hand summary adds up and the scoreboard gained it (AC-25)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(MENU)
  await startMatch(page, 'Shelem')

  const before = (await engineView(page)).scores
  const ended = await playOneHand(page)
  expect(ended.last_hand, 'the wire carries the hand').not.toBeNull()
  await expectSummary(page, ended, before)
})

test('a full match reaches 1200 and ends on Play again and Menu (AC-26, AC-28)', async ({ page }) => {
  test.setTimeout(240_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(MENU)
  await startMatch(page, 'Shelem')

  expect((await engineView(page)).target, 'the target is the one constant (AC-27)').toBe(1200)

  let previous = [0, 0]
  let hands = 0
  const deadline = Date.now() + 200_000
  for (;;) {
    if (Date.now() > deadline) throw new Error(`the match did not end: ${hands} hands played`)
    const view = await engineView(page)
    if (view.phase === 'match_complete') break
    if (view.phase !== 'hand_complete') {
      await playShelemMove(page)
      await page.waitForTimeout(15)
      continue
    }
    await expect(page.getByTestId('hand-summary')).toBeVisible({ timeout: 10_000 })
    await expectSummary(page, view, previous)
    previous = view.scores
    hands += 1
    await nextHand(page)
  }

  const ended = await engineView(page)
  await expect(page.getByTestId('match-end')).toBeVisible({ timeout: 20_000 })
  expect(hands, 'a 1200 match is several hands').toBeGreaterThan(2)
  const winner = ended.winner === 'a' ? 0 : 1
  const scores = ended.scores
  expect(scores[winner], 'the winner is at the target').toBeGreaterThanOrEqual(1200)
  expect(scores[winner], 'and the winner is the higher score').toBe(Math.max(...scores))
  await expect(page.locator('.match-end__winner')).toHaveAttribute(
    'data-won',
    winner === 0 ? 'true' : 'false',
  )
  console.log(`match: ${hands} hands, ${scores[0]} to ${scores[1]}`)

  // Menu: the finished match is not live any more, so it offers a fresh Play, not a resume.
  await page.locator('.match-end__menu').click()
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await expect(resumeButton(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New match' })).toHaveCount(0)

  // Back to the end screen, then Play again: a fresh 0–0 match at hand 1, no leftover summary.
  await page.goBack()
  await expect(page.getByTestId('match-end')).toBeVisible()
  await page.getByTestId('play-again').click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'auction')
  const fresh = await engineView(page)
  expect(fresh.scores).toEqual([0, 0])
  expect(fresh.hand_no).toBe(1)
  await expect(page.getByTestId('hand-summary')).toHaveCount(0)
  await expect(page.getByTestId('contract-line')).toHaveCount(0)
})

// --- T11: digits, the language switch mid-summary, and greyscale cues ----------------------

const PERSIAN = '۰۱۲۳۴۵۶۷۸۹'
const latinDigits = (text: string): string =>
  text.replace(/[۰-۹]/g, (digit) => String(PERSIAN.indexOf(digit)))
const numbersIn = (text: string): number[] => (latinDigits(text).match(/\d+/g) ?? []).map(Number)

/** The pause sheet, one language, and back to the board: the same match, re-labelled. */
async function switchLanguage(
  page: Page,
  target: 'فارسی' | 'English',
  resume: 'Resume' | 'ادامه',
): Promise<void> {
  await page.getByTestId('pause').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: target }).click()
  await sheet.getByRole('button', { name: resume }).click()
  await expect(sheet).toBeHidden()
}

/** A fresh match from the menu, whether the engine still holds a live one or a finished one. */
async function restartMatch(page: Page, url = MENU): Promise<void> {
  await page.goto(url)
  await page.getByRole('button', { name: 'Shelem', exact: true }).click()
  const next = page.locator('.menu__secondary')
  if ((await next.count()) > 0) await next.click()
  else await playButton(page).click()
  await expect(page.getByTestId('table')).toBeVisible()
}

/**
 * The human's own auction turn, or false when the auction resolved without one: three passes before
 * the last seat force that seat's 100, which can be ours before we ever see the ladder.
 */
async function humanAuctionTurn(page: Page): Promise<boolean> {
  const deadline = Date.now() + 25_000
  while (Date.now() < deadline) {
    const view = await engineView(page)
    if (view.phase === 'auction' && view.current === 'south') return true
    if (view.phase !== 'auction') return false
    await page.waitForTimeout(50)
  }
  return false
}

test('Persian digits reach every new number and the score stays a bidi island (AC-38, AC-37)', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(MENU)
  await startMatch(page, 'Shelem')
  const opened = await ourAuctionTurn(page)

  await switchLanguage(page, 'فارسی', 'ادامه')
  await expect(page.getByTestId('auction')).toContainText('حراج')

  // Every rung of the ladder is Persian, over the engine's own amounts.
  const ladder = await page.getByTestId('auction-bid').allTextContents()
  expect(ladder.length).toBeGreaterThan(0)
  for (const rung of ladder) expect(rung, 'a Persian bid value').toMatch(/^[۰-۹]+$/)
  expect(Number(latinDigits(ladder[0] ?? '')), "the first rung is the engine's").toBe(
    opened.auction?.legal_bids[0],
  )

  // Bid the top: the exchange is ours, and its count is Persian before a card is chosen.
  await page.getByTestId('auction-bid').last().click()
  await expect(page.getByTestId('discard')).toBeVisible()
  const count = page.getByTestId('discard-count')
  await expect(count).toContainText('۰ از ۴')
  expect(await count.innerText(), 'the count is Persian throughout').not.toMatch(/[0-9]/)
  for (const index of [0, 1, 2, 3]) {
    await page.getByTestId('hand-rail').locator('.card-button').nth(index).click()
  }
  await page.getByTestId('discard-confirm').click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')

  // The header: the declarer, the bid and the trick pair in Persian; card ranks stay Latin.
  const contract = (await page.getByTestId('contract-line').innerText()).replace(/\s+/g, ' ')
  expect(contract, 'the declarer in fa').toContain('شما')
  expect(contract, 'a Persian bid and tricks').toMatch(/[۰-۹]/)
  expect(contract, 'no Latin digits left').not.toMatch(/[0-9]/)
  const ranks = await page.locator('.card-face__rank').allTextContents()
  expect(ranks.length, 'the hand is dealt').toBeGreaterThan(0)
  for (const rank of ranks) expect(rank, 'a Latin card rank').toMatch(/^(10|[2-9JQKA])$/)

  const bidi = await page.getByTestId('scoreboard').evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      direction: style.direction,
      unicodeBidi: style.unicodeBidi,
      dir: element.getAttribute('dir'),
    }
  })
  expect(bidi, 'the score is an LTR island').toEqual({
    direction: 'ltr',
    unicodeBidi: 'isolate',
    dir: 'ltr',
  })

  // The summary's numbers are Persian and still the engine's own halves.
  const ended = await playOneHand(page)
  const hand = ended.last_hand
  if (hand === null || hand.shelem === null) throw new Error('a Shelem hand summary')
  const shelem = hand.shelem
  const rows = await page.getByTestId('hand-summary-rows').locator('dd').allTextContents()
  expect(rows, 'four rows').toHaveLength(4)
  for (const row of rows) expect(row, 'a Persian summary value').toMatch(/^[۰-۹\u2009\u2013 ]+$/)
  expect(rows.map(numbersIn), 'the same numbers, in Persian').toEqual([
    hand.tricks,
    shelem.card_points,
    shelem.trick_points,
    hand.points,
  ])
  expect(numbersIn(await page.getByTestId('scoreboard').innerText()), 'the score, in Persian').toEqual(
    ended.scores,
  )
  expect(await page.getByTestId('summary-contract').innerText(), 'the bid is Persian').toMatch(/[۰-۹]/)
  await page.screenshot({ path: 'e2e/__screenshots__/shelem-summary-fa.png' })

  // And back to en on the same finished hand, inside the second AC-37 allows.
  await switchLanguage(page, 'English', 'Resume')
  await expect(page.getByTestId('hand-summary')).toContainText('Card points', { timeout: 1000 })
  await expect(page.getByTestId('summary-contract')).toContainText(/Made|Failed/, { timeout: 1000 })
  const after = await engineView(page)
  expect({ phase: after.phase, hand: after.hand_no, scores: after.scores }).toEqual({
    phase: 'hand_complete',
    hand: ended.hand_no,
    scores: ended.scores,
  })
  for (const row of await page.getByTestId('hand-summary-rows').locator('dd').allTextContents()) {
    expect(row, 'back to Latin digits').toMatch(/^[0-9\u2009\u2013 ]+$/)
  }
})

/**
 * AC-42: every cue Shelem adds is a word or a shape, never a colour on its own. The page is greyed
 * before each screenshot, so the picture is what a colour-blind player gets, and each cue's word is
 * asserted beside it. The first auction runs at real bot pacing, because the passed seat's word
 * lives only while the auction is still open.
 */
test('the auction, exchange, header and summary keep their cues in greyscale (AC-42)', async ({
  page,
}) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const grey = (): Promise<void> =>
    page.evaluate(() => {
      document.documentElement.style.filter = 'grayscale(1)'
    })

  // Stage one, at real pacing: a passed seat and the bid holder's name, in greyscale.
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'Shelem', exact: true }).click()
  const next = page.locator('.menu__secondary')
  if ((await next.count()) > 0) await next.click()
  else await playButton(page).click()
  await expect(page.getByTestId('table')).toBeVisible()
  const passButton = page.getByTestId('auction-pass')
  let passedSeen = false
  for (let attempt = 0; attempt < 3 && !passedSeen; attempt += 1) {
    // Real pacing stays: the passed seat's word lives only while the auction is open.
    if (attempt > 0) await restartMatch(page, '/#/menu')
    if (!(await humanAuctionTurn(page))) continue
    // The bid holder's name is the other auction cue, and it is on screen before our pass.
    await expect(page.getByTestId('auction-best')).toContainText(
      /(You|Partner|Parisa|Arash|No bid|هنوز)/,
    )
    if (!(await passButton.isEnabled())) {
      // The forced opening bid, then Pass on the next turn.
      await page.getByTestId('auction-bid').first().click()
      if (!(await humanAuctionTurn(page))) continue
    }
    await passButton.click()
    // The pass is on the board for the length of the bots' own beats (0.35–1.5 s each).
    const south = page.locator('[data-testid="auction-seats"] [data-seat="south"]')
    try {
      await expect(south).toContainText('Passed', { timeout: 3000 })
      await expect(page.getByTestId('auction'), 'the auction is still open').toBeVisible({
        timeout: 1000,
      })
    } catch {
      continue
    }
    passedSeen = true
  }
  expect(passedSeen, 'a passed seat is on the board').toBe(true)
  await grey()
  await page.screenshot({ path: 'e2e/__screenshots__/shelem-grey-auction.png' })

  // Stage two, at ?think=0: win at the top, so the exchange, the header and the summary are ours.
  await page.goto(MENU)
  await restartMatch(page)
  let declared = false
  for (let attempt = 0; attempt < 4 && !declared; attempt += 1) {
    if (attempt > 0) await restartMatch(page)
    if (!(await humanAuctionTurn(page))) continue
    const view = await engineView(page)
    if ((view.auction?.legal_bids.length ?? 0) === 0) continue
    await page.getByTestId('auction-bid').last().click()
    // Read the close from the engine: 165 cannot be outbid, but a bot may have bid it first.
    let winner: string | null = null
    const closed = Date.now() + 15_000
    while (Date.now() < closed && winner === null) {
      const now = await engineView(page)
      if (now.phase !== 'auction') winner = now.auction?.declarer ?? 'none'
      else await page.waitForTimeout(25)
    }
    declared = winner === 'south'
  }
  expect(declared, 'the human declares at the top bid').toBe(true)
  await expect(page.getByTestId('discard')).toBeVisible({ timeout: 5000 })
  const unset = page.getByTestId('trump-pill')
  await expect(unset, 'trump is unset in words').toHaveText('Trump not set')
  await expect(unset.locator('.trump-pill__shape'), 'and in a shape').toHaveCount(1)
  await expect(page.getByTestId('contract-line'), 'the declarer is named').toContainText('You')
  await grey()
  await page.screenshot({ path: 'e2e/__screenshots__/shelem-grey-exchange.png' })

  for (const index of [0, 1, 2, 3]) {
    await page.getByTestId('hand-rail').locator('.card-button').nth(index).click()
  }
  await page.getByTestId('discard-confirm').click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')
  await expect(page.getByTestId('contract-line')).toContainText('You')
  await page.screenshot({ path: 'e2e/__screenshots__/shelem-grey-header.png' })

  const ended = await playOneHand(page)
  const made = ended.last_hand?.shelem?.made ?? false
  const result = page.getByTestId('summary-contract').locator('[data-made]')
  await expect(result, 'the result is a word').toHaveText(made ? 'Made' : 'Failed')
  await expect(result, 'and the attribute agrees').toHaveAttribute('data-made', String(made))
  await page.screenshot({ path: 'e2e/__screenshots__/shelem-grey-summary.png' })
})
