import { expect, type Page, test } from '@playwright/test'

// Pinned so the suite means the same thing on a fa-locale machine (same rule as shell/i18n/cards).
test.use({ locale: 'en-US' })

const TAP_MIN = 44
const TERMS = ['حاکم', 'حکم', 'کت', 'حکم‌کتی', 'دل', 'خشت', 'پیک', 'گشنیز', 'آس', 'شاه', 'بی‌بی', 'سرباز']

const help = (page: Page) => page.getByTestId('help')

async function openHelpFromMenu(page: Page) {
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'Help' }).click()
  await expect(help(page)).toBeVisible()
}

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

async function backSide(page: Page) {
  const back = await page.locator('.help__back').boundingBox()
  const root = await help(page).boundingBox()
  if (back === null || root === null) throw new Error('back control or help page missing')
  return back.x + back.width / 2 < root.x + root.width / 2 ? 'left' : 'right'
}

test('menu → help → back returns to the menu (AC-40, AC-44)', async ({ page }) => {
  await openHelpFromMenu(page)
  expect(page.url(), 'the route carries its origin').toContain('#/help?from=menu')
  await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible()

  // AC-45: the two controls on this page are full-size targets.
  const controls = await page.locator('.help__back, .help__index-item').evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().height),
  )
  expect(controls.length).toBeGreaterThan(1)
  for (const height of controls) expect(height).toBeGreaterThanOrEqual(TAP_MIN)

  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByTestId('menu')).toBeVisible()
  expect(page.url()).toContain('#/menu')
})

test('pause → help → back returns to the pause sheet (AC-40, AC-44)', async ({ page }) => {
  await page.goto('/#/pause')
  await page.getByRole('dialog').getByRole('button', { name: 'Help' }).click()
  await expect(help(page)).toBeVisible()
  expect(page.url(), 'the route carries its origin').toContain('#/help?from=pause')

  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByTestId('pause-sheet')).toBeVisible()
  expect(page.url()).toContain('#/pause')
})

test('help scrolls to the bottom at 360x640 in en and fa, Shelem marked coming soon (AC-44, AC-42)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await openHelpFromMenu(page)

  expect(await horizontalOverflow(page), 'no sideways scroll').toBeLessThanOrEqual(1)
  const scrolls = await help(page).evaluate((element) => element.scrollHeight > element.clientHeight + 1)
  expect(scrolls, 'help scrolls vertically on the smallest phone').toBe(true)

  const chrome = await page.evaluate(() => {
    const top = getComputedStyle(document.querySelector<HTMLElement>('.help__top')!)
    const index = getComputedStyle(document.querySelector<HTMLElement>('.help__index')!)
    return { sticky: top.position, overflow: index.overflowX }
  })
  expect(chrome.sticky, 'index bar stays put while the page scrolls').toBe('sticky')
  expect(chrome.overflow, 'index is a scrollable strip').toBe('auto')

  await expect(page.getByText('Coming soon')).toBeVisible()
  await help(page).evaluate((element) => element.scrollTo(0, element.scrollHeight))
  await expect(page.locator('#help-shelem-score')).toBeInViewport()

  await help(page).evaluate((element) => element.scrollTo(0, 0))
  await page.screenshot({ path: 'e2e/__screenshots__/help-en-360x640.png' })

  // fa comes from dir alone: same markup, mirrored layout, Persian digits in the prose (AC-12).
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'فارسی' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await page.getByRole('button', { name: 'راهنما' }).click()
  await expect(help(page)).toBeVisible()

  expect(await horizontalOverflow(page), 'no sideways scroll in fa').toBeLessThanOrEqual(1)
  await expect(page.locator('#help-deal p')).toContainText('۵۲')
  await expect(page.getByText('به‌زودی')).toBeVisible()

  await help(page).evaluate((element) => element.scrollTo(0, element.scrollHeight))
  await expect(page.locator('#help-shelem-score')).toBeInViewport()

  await help(page).evaluate((element) => element.scrollTo(0, 0))
  await page.screenshot({ path: 'e2e/__screenshots__/help-fa-360x640.png' })
})

test('the section index navigates, and Back mirrors with the locale (AC-42, AC-44)', async ({ page }) => {
  await openHelpFromMenu(page)
  const index = page.getByRole('navigation', { name: 'Sections' })

  await index.getByRole('button', { name: 'Scoring', exact: true }).click()
  await expect(page.getByRole('heading', { level: 3, name: 'Scoring', exact: true })).toBeInViewport()
  expect(await help(page).evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await expect(index, 'the strip is still reachable after jumping').toBeInViewport()

  // AC-44: the jumped-to heading must clear the sticky bar, not sit under it.
  const geometry = await page.evaluate(() => ({
    bar: document.querySelector<HTMLElement>('.help__top')!.getBoundingClientRect().bottom,
    heading: document.querySelector<HTMLElement>('#help-score h3')!.getBoundingClientRect().top,
  }))
  expect(geometry.heading).toBeGreaterThanOrEqual(geometry.bar - 1)

  expect(await backSide(page), 'back sits at the inline start (left in en)').toBe('left')

  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'فارسی' }).click()
  await page.getByRole('button', { name: 'راهنما' }).click()
  expect(await backSide(page), 'back mirrors to the inline start (right in fa)').toBe('right')
})

test('the vocabulary table carries the researched terms and four suit glyphs (AC-43, AC-11)', async ({
  page,
}) => {
  await openHelpFromMenu(page)
  const table = page.locator('.help__vocab')
  await expect(table.locator('tbody tr')).toHaveCount(12)
  await expect(table.locator('svg')).toHaveCount(4)

  const text = (await table.textContent()) ?? ''
  for (const term of TERMS) expect(text, term).toContain(term)
})
