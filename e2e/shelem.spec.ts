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
