import { expect, test } from '@playwright/test'

// The default locale is pinned so the suite means the same thing on a fa-locale machine.
test.use({ locale: 'en-US' })

// Score strings carry U+2009 thin spaces around the U+2013 en dash (AC-12).
const SCORE_FA = '۲\u2009\u2013\u2009۱'

test('en → fa switches every string, mirrors the document and survives reload', async ({ page }) => {
  await page.goto('/#/menu')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('dir', 'ltr')
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()

  await page.getByRole('button', { name: 'فارسی' }).click()

  await expect(html).toHaveAttribute('dir', 'rtl', { timeout: 1000 })
  await expect(html).toHaveAttribute('lang', 'fa', { timeout: 1000 })
  await expect(page.getByRole('button', { name: 'بازی' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'راهنما' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'زبان' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'فارسی' })).toHaveAttribute('aria-pressed', 'true')

  await page.screenshot({ path: 'e2e/__screenshots__/menu-fa-360x640.png' })

  await page.goto('/#/table')
  await expect(page.getByTestId('table')).toBeVisible()
  const score = page.getByTestId('scoreboard')
  expect(await score.textContent()).toBe(SCORE_FA)

  const bidi = await score.evaluate((element) => {
    const style = getComputedStyle(element)
    return { direction: style.direction, unicodeBidi: style.unicodeBidi, dir: element.getAttribute('dir') }
  })
  expect(bidi).toEqual({ direction: 'ltr', unicodeBidi: 'isolate', dir: 'ltr' })

  await page.setViewportSize({ width: 360, height: 640 })
  await page.screenshot({ path: 'e2e/__screenshots__/table-fa-360x640.png' })
  await page.setViewportSize({ width: 800, height: 1280 })
  await page.screenshot({ path: 'e2e/__screenshots__/table-fa-800x1280.png' })

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
  expect(await page.getByTestId('scoreboard').textContent()).toBe(SCORE_FA)

  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr', { timeout: 1000 })
  await expect(page.locator('html')).toHaveAttribute('lang', 'en', { timeout: 1000 })
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
})

test('fa: the Pasur board keeps Persian digits, Latin ranks and LTR islands inside RTL (T8)', async ({
  page,
}) => {
  // `/__engine5` keeps this scan from resetting `match.spec.ts`'s live match in the same project.
  await page.route('**/__engine', (route) => {
    const request = route.request()
    const url = request.url().replace('/__engine', '/__engine5')
    const original = request.postData()
    if (original !== null) {
      const parsed = JSON.parse(original) as { type?: string; seed?: number | null }
      if (parsed.type === 'start_match') {
        parsed.seed = 20
        return route.continue({ url, postData: JSON.stringify(parsed) })
      }
    }
    return route.continue({ url })
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?think=0#/menu')
  await page.getByRole('button', { name: 'فارسی' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await page.getByRole('button', { name: 'پاسور', exact: true }).click()
  const next = page.locator('.menu__secondary')
  if ((await next.count()) > 0) await next.click()
  else await page.getByRole('button', { name: 'بازی', exact: true }).click()
  await expect(page.getByTestId('table')).toHaveAttribute('data-game', 'pasur')

  const header = page.getByTestId('table-header')
  await expect(header).toContainText('۶۲')
  expect(await header.innerText(), 'no Latin digits in the Persian header').not.toMatch(/[0-9]/)
  const deck = page.getByTestId('pasur-deck')
  await expect(deck).toContainText('۴۰')
  const bidi = await deck.locator('b').evaluate((element) => {
    const style = getComputedStyle(element)
    return { direction: style.direction, unicodeBidi: style.unicodeBidi, dir: element.getAttribute('dir') }
  })
  expect(bidi, 'the number is an LTR island in the Persian page').toEqual({
    direction: 'ltr',
    unicodeBidi: 'isolate',
    dir: 'ltr',
  })
  for (const id of ['pasur-pile-0', 'pasur-pile-1', 'pasur-surs-0', 'pasur-surs-1', 'pasur-score-0', 'pasur-score-1']) {
    await expect(page.getByTestId(id)).toHaveText('۰')
  }

  const ranks = await page.locator('.card-face__rank').allTextContents()
  expect(ranks.length).toBeGreaterThanOrEqual(8)
  for (const rank of ranks) expect(rank, 'a Latin card rank').toMatch(/^(10|[2-9JQKA])$/)
  const names = await page
    .getByTestId('hand-rail')
    .locator('.card-button')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') ?? ''))
  expect(names).toHaveLength(4)
  for (const name of names) expect(name, 'a Persian card name').not.toContain(' of ')

  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    'no sideways scroll in fa',
  ).toBeLessThanOrEqual(1)
})

test.describe('first launch', () => {
  test.use({ locale: 'fa-IR' })

  test('picks fa from the OS locale when nothing is stored (AC-9)', async ({ page }) => {
    await page.goto('/#/menu')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    await expect(page.getByRole('button', { name: 'بازی' })).toBeVisible()
  })
})

test('a stored language is applied before first paint (no flash)', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('varagh.locale', 'fa'))
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl')
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('fa')
})
