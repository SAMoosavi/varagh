import { expect, type Page, test } from '@playwright/test'

// Bidel owns `/__engine4` so this file's matches never reset the serial specs' matches (plan D6).
type WithEngineUrls = Page & { __engineUrls?: string[] }

test.beforeEach(async ({ page }) => {
  const urls: string[] = ((page as WithEngineUrls).__engineUrls = [])
  await page.route('**/__engine', (route) => {
    const url = route.request().url().replace('/__engine', '/__engine4')
    urls.push(url)
    return route.continue({ url })
  })
})

// ?think=0 skips the bot presentation delay, as in the other specs.
const MENU = '/?think=0#/menu'
const TAP_MIN = 44
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹'

/** The fan overlaps, so a thumb lands on a card's exposed strip, never its centre. */
const STRIP = { x: 8, y: 24 }

const playButton = (page: Page) => page.getByRole('button', { name: 'Play' })
const bidelOption = (page: Page) => page.getByRole('button', { name: 'Bidel', exact: true })
const passingPanel = (page: Page) => page.getByTestId('passing')
const passingCount = (page: Page) => page.getByTestId('passing-count')
const heartsPill = (page: Page) => page.getByTestId('hearts-pill')
const cards = (page: Page) => page.getByTestId('hand-rail').locator('.card-button')

/** One fixture-backed view, as the app sees it: the engine's own answers, never re-derived here. */
interface WireBidelHand {
  penalty: number[]
  moon: string | null
}

interface WireView {
  phase: string
  current: string
  hand_no: number
  penalties: number[]
  hearts_broken: boolean
  first_trick: boolean
  hand_counts: number[]
  last_hand: { bidel: WireBidelHand | null } | null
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

/** A Bidel match from the menu, whether the engine still holds a live one or a finished one. */
async function startBidel(page: Page): Promise<void> {
  await page.goto(MENU)
  await bidelOption(page).click()
  await expect(bidelOption(page)).toHaveAttribute('aria-pressed', 'true')
  const next = page.locator('.menu__secondary')
  if ((await next.count()) > 0) await next.click()
  else await playButton(page).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-game', 'bidel')
}

/** The direction sentence as a player reads it, whitespace collapsed for comparison. */
async function passSentence(page: Page): Promise<string> {
  const text = await passingPanel(page).locator('.passing__direction').innerText()
  return text.replace(/\s+/g, ' ').trim()
}

/** Three cards and Confirm, by mouse, the way a thumb does it. */
async function passThree(page: Page, chosen: number[] = [0, 1, 2]): Promise<void> {
  await expect(passingCount(page)).toHaveText('0 of 3 selected')
  await expect(page.getByTestId('passing-confirm')).toBeDisabled()
  for (const index of chosen) await cards(page).nth(index).click({ position: STRIP })
  await expect(passingCount(page)).toHaveText('3 of 3 selected')
  await expect(page.getByTestId('passing-confirm')).toBeEnabled()
  await page.getByTestId('passing-confirm').click()
}

/** The exchange is atomic: our three go now, the table's three arrive, then the play opens. */
async function waitForTable(page: Page): Promise<void> {
  // `data-waiting` is the panel's own state and reads the same in both languages.
  await expect(passingPanel(page)).toHaveAttribute('data-waiting', 'true')
  await expect
    .poll(async () => (await engineView(page)).phase, { timeout: 30_000 })
    .toBe('playing')
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing')
  await expect(passingPanel(page)).toHaveCount(0)
}

/**
 * One move of a Bidel hand on the DOM, in the order the phases appear: the exchange's three cards
 * and Confirm, then a legal card. The board re-renders faster than Playwright's stability wait,
 * which is why the long walk cannot use `.click()`; the taps a person actually makes are the ones
 * the tests above drive with the pointer.
 */
async function playBidelMove(page: Page): Promise<void> {
  await page.evaluate(() => {
    const find = (selector: string): HTMLButtonElement | null =>
      document.querySelector<HTMLButtonElement>(selector)
    const all = (selector: string): HTMLButtonElement[] => [
      ...document.querySelectorAll<HTMLButtonElement>(selector),
    ]
    const confirm = find('[data-testid="passing-confirm"]')
    if (confirm !== null) {
      if (!confirm.disabled) {
        confirm.click()
        return
      }
      const chosen = all('[data-testid="hand-rail"] .card-button[aria-pressed="true"]').length
      for (const card of all(
        '[data-testid="hand-rail"] .card-button[aria-pressed="false"]',
      ).slice(0, 3 - chosen)) {
        card.click()
      }
      return
    }
    find('[data-testid="card-button"][data-legal="true"]')?.click()
  })
}

/** Every seat's score on the board, in wire order: south, east, north, west. */
async function seatTotals(page: Page): Promise<number[]> {
  return page.evaluate(() =>
    ['south', 'east', 'north', 'west'].map((seat) =>
      Number(
        (document.querySelector(`[data-testid="seat-${seat}"] .seat__tricks`)?.textContent ?? '')
          .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
          .replace(/\u2212/g, '-')
          .trim(),
      ),
    ),
  )
}

/**
 * A finished hand's numbers against the view that produced them (AC-10, AC-11, AC-12): one row per
 * seat, four scores that sum to 26 unless someone shot the moon, and four totals on the board that
 * gained exactly this hand.
 */
async function expectSummary(page: Page, view: WireView, previous: number[]): Promise<void> {
  const hand = view.last_hand
  if (hand === null || hand.bidel === null) throw new Error('a Bidel hand summary')
  const bidel = hand.bidel

  const rows = await page
    .getByTestId('hand-summary-rows')
    .locator('dd')
    .evaluateAll((cells) => cells.map((cell) => Number((cell.textContent ?? '').trim())))
  expect(rows, 'one number per seat, in seat order').toEqual(bidel.penalty)
  const total = rows.reduce((sum, value) => sum + value, 0)
  expect(
    total,
    bidel.moon === null ? 'a hand is 26 points against the table' : 'the moon pays three seats 26',
  ).toBe(bidel.moon === null ? 26 : 78)
  if (bidel.moon !== null) {
    expect(rows.filter((value) => value === 0).length, 'the shooter scores nothing').toBe(1)
    await expect(page.getByTestId('summary-moon')).toBeVisible()
  }

  expect(await seatTotals(page), 'the board already holds the scores').toEqual(view.penalties)
  expect(
    view.penalties.map((value, seat) => (previous[seat] ?? 0) - value),
    'each score lost that seat’s points',
  ).toEqual(bidel.penalty)
}

/** Plays the current hand to its summary, driving the exchange by the DOM when it is still open. */
async function playOneHand(page: Page): Promise<WireView> {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    const view = await engineView(page)
    if (view.phase === 'hand_complete' || view.phase === 'match_complete') {
      if (view.phase === 'hand_complete') {
        await expect(page.getByTestId('hand-summary')).toBeVisible({ timeout: 10_000 })
      }
      return view
    }
    await playBidelMove(page)
    await page.waitForTimeout(15)
  }
  throw new Error('the hand did not end within 120 s')
}

async function nextHand(page: Page): Promise<void> {
  await page.getByTestId('begin-next-hand').click()
  // One click, never two: the summary is gone before the next call can tap it again.
  await expect
    .poll(async () => (await engineView(page)).phase, { timeout: 10_000 })
    .not.toBe('hand_complete')
}

test('a whole match by mouse: three cards to the right, a hand played out, and hand 4 passes nothing', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await startBidel(page)

  // Hand 1 — the exchange names where the cards go, in words, and refuses before three.
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'passing')
  await expect(passingPanel(page)).toBeVisible()
  expect(await passSentence(page)).toBe('Pass to the right this hand.')
  for (const control of ['passing-undo', 'passing-confirm']) {
    const box = await page.getByTestId(control).boundingBox()
    expect(box?.width ?? 0, `${control} width`).toBeGreaterThanOrEqual(TAP_MIN)
    expect(box?.height ?? 0, `${control} height`).toBeGreaterThanOrEqual(TAP_MIN)
  }
  // Nobody can play during the exchange, so this is the dealt hand: thirteen, four ways.
  const dealt = await engineView(page)
  expect(dealt.hand_no, 'the first hand').toBe(1)
  expect(dealt.hand_counts, 'thirteen each').toEqual([13, 13, 13, 13])

  await passThree(page)
  await waitForTable(page)
  const opened = await engineView(page)
  expect(opened.hearts_broken, 'a heart is broken before a hard pull starts').toBe(false)

  let previous = opened.penalties
  const first = await playOneHand(page)
  await expectSummary(page, first, previous)
  previous = first.penalties
  await nextHand(page)

  // Hand 2 — the same panel, the other way: the cycle, asserted as a sentence, not a pixel.
  expect(await passSentence(page)).toBe('Pass to the left this hand.')
  await passThree(page)
  await waitForTable(page)
  const second = await playOneHand(page)
  await expectSummary(page, second, previous)
  previous = second.penalties
  await nextHand(page)

  // Hand 3 — across the table.
  expect(await passSentence(page)).toBe('Pass across this hand.')
  await passThree(page)
  await waitForTable(page)
  const third = await playOneHand(page)
  await expectSummary(page, third, previous)
  await nextHand(page)

  // Hand 4 — no exchange at all: the board opens on the play with a full hand and no panel.
  await expect(page.getByTestId('table')).toHaveAttribute('data-phase', 'playing', {
    timeout: 15_000,
  })
  const fourth = await engineView(page)
  expect(fourth.hand_no, 'the fourth hand').toBe(4)
  expect(fourth.phase, 'hand 4 opens on the play, not on a panel').toBe('playing')
  await expect(passingPanel(page)).toHaveCount(0)
  await expect(passingCount(page)).toHaveCount(0)
  await expect(page.getByTestId('table-header')).toContainText('Hand 4')
  expect(await cards(page).count(), 'thirteen cards, none traded').toBe(13)
})

test('fa: the count and the four penalties are Persian, the ranks stay Latin, the numbers stay LTR', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await startBidel(page)

  await page.getByTestId('pause').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'فارسی' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await sheet.getByRole('button', { name: 'ادامه' }).click()
  await expect(sheet).toBeHidden()

  // The exchange, in Persian: the count is Persian before and after a card is chosen.
  await expect(passingPanel(page)).toContainText('پاس')
  await expect(passingCount(page)).toContainText('۰ از ۳')
  await cards(page).nth(0).click({ position: STRIP })
  await expect(passingCount(page)).toContainText('۱ از ۳')
  expect(await passingCount(page).innerText(), 'no Latin digit left').not.toMatch(/[0-9]/)

  // The hand's ranks never take Persian digits (AC-12): only the numbers around them do.
  const ranks = await page.locator('.card-face__rank').allTextContents()
  expect(ranks.length, 'the hand is dealt').toBeGreaterThan(0)
  for (const rank of ranks) expect(rank, 'a Latin card rank').toMatch(/^(10|[2-9JQKA])$/)

  for (const index of [1, 2]) await cards(page).nth(index).click({ position: STRIP })
  await page.getByTestId('passing-confirm').click()
  await waitForTable(page)
  expect(await seatTotals(page), 'four zeros, no Latin digit').toEqual([0, 0, 0, 0])
  await expect(page.getByTestId('penalty-label')).toHaveText('امتیاز')

  // Four penalties at the summary, in Persian, over the engine's own numbers.
  const ended = await playOneHand(page)
  const hand = ended.last_hand
  if (hand === null || hand.bidel === null) throw new Error('a Bidel hand summary')
  const rows = await page.getByTestId('hand-summary-rows').locator('dd').allTextContents()
  expect(rows, 'four rows').toHaveLength(4)
  for (const row of rows) expect(row, 'a Persian summary value').toMatch(/^[۰-۹]+$/)
  expect(
    rows.map((row) => Number(row.replace(/[۰-۹]/g, (digit) => String(PERSIAN.indexOf(digit))))),
    'the same four numbers, in Persian',
  ).toEqual(hand.bidel.penalty)
  for (const seat of ['south', 'east', 'north', 'west']) {
    expect(
      await page.getByTestId(`seat-${seat}`).locator('.seat__tricks').innerText(),
      `${seat}'s score is a minus (U+2212) and Persian digits`,
    ).toMatch(/^\u2212?[۰-۹]+$/)
  }

  // The numbers stay a bidi island inside the Persian page.
  const bidi = await page
    .getByTestId('hand-summary-rows')
    .locator('dd')
    .first()
    .evaluate((element) => ({
      direction: getComputedStyle(element).direction,
      dir: element.getAttribute('dir'),
    }))
  expect(bidi, 'the penalty column is an LTR island').toEqual({ direction: 'ltr', dir: 'ltr' })
  await page.screenshot({ path: 'e2e/__screenshots__/bidel-summary-fa.png' })
})

/**
 * AC-16/AC-18: every cue Bidel adds is a word or a shape, never a colour on its own. The page is
 * greyed before each screenshot, so the picture is what a colour-blind player gets, and each cue's
 * word is asserted beside it — the pass direction next to its arrow, the four numbers next to the
 * words that say they are penalties.
 */
test('the passing panel and the four-seat scoreboard keep their cues in greyscale', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const grey = (): Promise<void> =>
    page.evaluate(() => {
      document.documentElement.style.filter = 'grayscale(1)'
    })

  await startBidel(page)
  await expect(passingPanel(page).locator('.passing__glyph')).toHaveCount(1)
  await expect(passingPanel(page).locator('.passing__glyph')).toHaveAttribute(
    'data-direction',
    'right',
  )
  expect(await passSentence(page)).toContain('to the right')
  await grey()
  await page.screenshot({ path: 'e2e/__screenshots__/bidel-grey-passing.png' })

  // Both directions on the board: the second hand's arrow points the other way, in words too.
  await passThree(page)
  await waitForTable(page)
  await playOneHand(page)
  await nextHand(page)
  expect(await passSentence(page)).toBe('Pass to the left this hand.')
  await expect(passingPanel(page).locator('.passing__glyph')).toHaveAttribute(
    'data-direction',
    'left',
  )

  // The four-seat scoreboard: a number per seat, and the unit named once in the header.
  await passThree(page)
  await waitForTable(page)
  await expect(page.getByTestId('penalty-label')).toBeVisible()
  for (const seat of ['south', 'east', 'north', 'west']) {
    await expect(page.getByTestId(`seat-${seat}`)).toBeInViewport()
  }
  await page.mouse.move(0, 0)
  await page.waitForTimeout(200)
  await grey()
  await page.screenshot({ path: 'e2e/__screenshots__/bidel-grey-scoreboard.png' })
})

test('the hearts pill is absent until a heart is discarded, and says so after', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await startBidel(page)

  // Nothing is broken at the deal, and nothing claims to be.
  await expect(heartsPill(page)).toHaveCount(0)
  expect((await engineView(page)).hearts_broken).toBe(false)

  // Our three cards and the table's, then the play opens.
  const opening = Date.now() + 30_000
  while ((await engineView(page)).phase === 'passing' && Date.now() < opening) {
    await playBidelMove(page)
    await page.waitForTimeout(15)
  }

  // The first trick bans hearts outright, so the pill is absent with the first card on the table —
  // a fixed point, not a race against a hand that is already moving.
  await expect.poll(async () => (await engineView(page)).phase, { timeout: 30_000 }).toBe('playing')
  expect((await engineView(page)).first_trick, 'the board opens on the first trick').toBe(true)
  await expect(heartsPill(page)).toHaveCount(0)

  const deadline = Date.now() + 150_000
  let seen = false
  while (Date.now() < deadline && !seen) {
    const view = await engineView(page)
    if (view.phase === 'playing' && view.hearts_broken) {
      // The pill is a heart glyph and the words, on the board's own pill line.
      await expect(heartsPill(page)).toBeVisible()
      await expect(heartsPill(page)).toContainText('Hearts broken')
      await expect(heartsPill(page).locator('svg')).toHaveCount(1)
      seen = true
      break
    }
    if (view.phase === 'hand_complete') {
      await nextHand(page)
      continue
    }
    await playBidelMove(page)
    await page.waitForTimeout(15)
  }
  expect(seen, 'a hand broke hearts').toBe(true)
})

/** Whose turn the engine says it is, read through the same bridge the board posts to. */
async function turn(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const response = await fetch('/__engine', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'view' }),
    })
    const body = (await response.json()) as { view: { current: string } }
    return body.view.current
  })
}

const boardSeq = (page: Page): Promise<number> =>
  page.evaluate(() =>
    Number(document.querySelector('[data-testid="table"]')?.getAttribute('data-seq') ?? -1),
  )

/** Tab forward until the element is the one the browser focused; false if it never is. */
async function tabTo(page: Page, selector: string, presses = 12): Promise<boolean> {
  for (let press = 0; press < presses; press += 1) {
    await page.keyboard.press('Tab')
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) {
      return true
    }
  }
  return false
}

const focusedText = (page: Page): Promise<string> =>
  page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')

test('the exchange and the hand are playable on the keyboard alone, with no pointer at all (AC-17)', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(MENU)
  await expect(page.getByTestId('menu')).toBeVisible()
  // Count the pointer, so "keyboard only" is proved and not just claimed.
  await page.evaluate(() => {
    const store = window as Window & { __pointer?: number }
    store.__pointer = 0
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
      window.addEventListener(type, () => (store.__pointer = (store.__pointer ?? 0) + 1), true)
    }
  })

  // The menu: Tab reaches the picker, Enter chooses Bidel, and the primary action starts the match.
  expect(await tabTo(page, '[aria-label="Game"] button:nth-child(3)', 8), 'a Bidel Tab stop').toBe(
    true,
  )
  await expect(bidelOption(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(bidelOption(page)).toHaveAttribute('aria-pressed', 'true')

  let primary = false
  for (let press = 0; press < 8 && !primary; press += 1) {
    await page.keyboard.press('Shift+Tab')
    primary = ['Play', 'Resume match'].includes(await focusedText(page))
  }
  expect(primary, 'the primary action is behind the picker').toBe(true)
  // A match the engine still holds is resumed from the same button; this test wants a fresh deal.
  if ((await focusedText(page)) === 'Resume match') {
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'New match' })).toBeFocused()
  } else {
    await expect(playButton(page)).toBeFocused()
  }
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('table')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-game', 'bidel')

  // AC-17: the panel takes focus when it opens, so the exchange is one Tab from the hand.
  await expect(passingPanel(page)).toBeVisible()
  expect(
    await page.evaluate(() => document.activeElement?.getAttribute('data-testid')),
    'focus moved into the passing panel',
  ).toBe('passing')

  expect(await tabTo(page, '[data-testid="hand-rail"] .card-button'), 'Tab reaches the hand').toBe(
    true,
  )
  for (let index = 0; index < 3; index += 1) {
    await page.keyboard.press('Space')
    await expect(cards(page).nth(index)).toHaveAttribute('aria-pressed', 'true')
    if (index < 2) await page.keyboard.press('Tab')
  }
  await expect(passingCount(page)).toHaveText('3 of 3 selected')

  // Back up to Confirm — the panel's own control, never a pointer.
  let confirmed = false
  for (let press = 0; press < 6 && !confirmed; press += 1) {
    await page.keyboard.press('Shift+Tab')
    confirmed = await page.evaluate(
      () => document.activeElement?.getAttribute('data-testid') === 'passing-confirm',
    )
  }
  expect(confirmed, 'Confirm is a Tab stop').toBe(true)
  await expect(page.getByTestId('passing-confirm')).toBeEnabled()
  await page.keyboard.press('Enter')
  await expect(passingCount(page)).toContainText('Cards passed')

  // Focus comes back to the hand the player is about to play from (AC-17).
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            document
              .querySelector('[data-testid="hand-rail"]')
              ?.contains(document.activeElement) ?? false,
        ),
      { timeout: 10_000 },
    )
    .toBe(true)

  // The other three pass; then a legal card is one Tab away and Enter plays it.
  await expect.poll(async () => (await engineView(page)).phase, { timeout: 30_000 }).toBe('playing')
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if ((await turn(page)) === 'south') break
    await page.waitForTimeout(25)
  }
  await expect(
    page.locator('[data-testid="hand-rail"] .card-button[data-legal="true"]').first(),
    'our turn offers a card',
  ).toBeVisible({ timeout: 10_000 })

  const reachable = await (async () => {
    for (let press = 0; press < 40; press += 1) {
      await page.keyboard.press('Tab')
      const onLegal = await page.evaluate(
        () =>
          document.activeElement?.matches(
            '[data-testid="hand-rail"] .card-button[data-legal="true"]',
          ) ?? false,
      )
      if (onLegal) return true
      if ((await turn(page)) !== 'south') return false
    }
    return false
  })()
  expect(reachable, 'a legal card is a Tab stop').toBe(true)

  const before = await boardSeq(page)
  await page.keyboard.press('Enter')
  await expect.poll(async () => boardSeq(page), { timeout: 10_000 }).not.toBe(before)

  expect(
    await page.evaluate(() => (window as Window & { __pointer?: number }).__pointer ?? 0),
    'no pointer event reached the page',
  ).toBe(0)
})

test('a score never rises above 0, and the end screen shows four non-positive totals', async ({
  page,
}) => {
  test.setTimeout(360_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await startBidel(page)

  const deadline = Date.now() + 300_000
  let view = await engineView(page)
  while (view.phase !== 'match_complete' && Date.now() < deadline) {
    view = await playOneHand(page)
    expect(
      view.penalties.every((score) => score <= 0),
      'every score counts down from 0, never up',
    ).toBe(true)
    if (view.phase === 'hand_complete') {
      await nextHand(page)
      view = await engineView(page)
    }
  }
  expect(view.phase, 'the match reaches its end screen').toBe('match_complete')
  await expect(page.getByTestId('match-end')).toBeVisible({ timeout: 20_000 })

  const totals = await page.getByTestId('bidel-totals').locator('dd').allTextContents()
  const values = totals.map((text) =>
    Number(
      text
        .replace(/[۰-۹]/g, (digit) => String(PERSIAN.indexOf(digit)))
        .replace(/\u2212/g, '-')
        .trim(),
    ),
  )
  expect(values, 'four totals on the end screen').toHaveLength(4)
  for (const value of values) expect(value, 'a score is never positive').toBeLessThanOrEqual(0)
  expect(values.some((value) => value <= -100), 'someone reached the losing line').toBe(true)
})
