import { expect, type Page, test } from '@playwright/test'

// Pinned so the suite means the same thing on a fa-locale machine (same rule as shell/i18n/cards).
test.use({ locale: 'en-US' })

const TAP_MIN = 44
const TERMS = [
  'حاکم',
  'حکم',
  'کت',
  'حکم‌کتی',
  'دل',
  'خشت',
  'پیک',
  'گشنیز',
  'آس',
  'شاه',
  'بی‌بی',
  'سرباز',
  // Shelem's own words (AC-45).
  'حراج',
  'زمین',
  'اعلام‌کننده',
  'پاس',
  'رسید',
  'نرسید',
  // Bidel's own words (AC-19).
  'بی‌دل',
  'بی‌بی پیک',
  'دل شکستن',
  'شلیک',
  // Pasur's own words (T8).
  'پاسور',
  'سور',
  'دسته',
  'یازده',
]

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

test('help scrolls to the bottom at 360x640 in en and fa, with no coming-soon badge (AC-43, AC-44)', async ({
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

  // AC-43: Shelem is a game the app plays, so the badge and its word are gone.
  await expect(page.locator('.help__badge')).toHaveCount(0)
  await expect(page.getByText('Coming soon')).toHaveCount(0)
  await help(page).evaluate((element) => element.scrollTo(0, element.scrollHeight))
  // Pasur's scoring is the last thing on the page now, so the bottom is where it lands.
  await expect(page.locator('#help-pasur-score')).toBeInViewport()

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
  await expect(page.getByText('به‌زودی')).toHaveCount(0)

  await help(page).evaluate((element) => element.scrollTo(0, element.scrollHeight))
  await expect(page.locator('#help-pasur-score')).toBeInViewport()

  await help(page).evaluate((element) => element.scrollTo(0, 0))
  await page.screenshot({ path: 'e2e/__screenshots__/help-fa-360x640.png' })
})

test('the section index navigates, and Back mirrors with the locale (AC-42, AC-44)', async ({ page }) => {
  await openHelpFromMenu(page)
  const index = page.getByRole('navigation', { name: 'Sections' })

  // Bidel's scoring section carries the same title as Hokm's, so the index has two "Scoring"
  // buttons and the page two "Scoring" headings; this jump is Hokm's, the first of each.
  await index.getByRole('button', { name: 'Scoring', exact: true }).first().click()
  await expect(page.locator('#help-score h3')).toBeInViewport()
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

test('the vocabulary table carries the researched terms and four suit glyphs (AC-43, AC-45, AC-11)', async ({
  page,
}) => {
  await openHelpFromMenu(page)
  const table = page.locator('.help__vocab')
  await expect(table.locator('tbody tr')).toHaveCount(26)
  await expect(table.locator('svg')).toHaveCount(4)

  const text = (await table.textContent()) ?? ''
  for (const term of TERMS) expect(text, term).toContain(term)
})

/**
 * AC-43/44: the Shelem bodies are the game this app plays — the bid as a floor, a failed bid worth
 * nothing, the discard as the first trick, the forced 100, the 330 slam, the fixed 1200 target, and
 * the doubled variant explicitly not played. Each sentence is asserted by the number or the word
 * that carries it, in both languages, so a future edit cannot quietly describe another game.
 */
/** The three Shelem bodies, in reading order; the heading's id is not their container. */
const shelemText = (page: Page): Promise<string> =>
  page.locator('#help-shelem-deal, #help-shelem-bidding, #help-shelem-score').allInnerTexts()
    .then((parts) => parts.join(' '))

test('the Shelem help describes the rules the app plays, in both languages (AC-43, AC-44)', async ({
  page,
}) => {
  await openHelpFromMenu(page)
  const english = (await shelemText(page)).replace(/\s+/g, ' ')
  for (const phrase of ['floor', 'scores nothing', 'first trick', 'must bid 100', '330', '1200', 'not played here']) {
    expect(english, `en: ${phrase}`).toContain(phrase)
  }
  expect(english, 'en: the target is fixed, not configurable').not.toMatch(/configurable|setting/)

  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'فارسی' }).click()
  await page.getByRole('button', { name: 'راهنما' }).click()
  await expect(help(page)).toBeVisible()
  const persian = (await shelemText(page)).replace(/\s+/g, ' ')
  for (const phrase of ['کف', 'صفر', 'اولین دست', 'باید ۱۰۰ بگوید', '۳۳۰', '۱۲۰۰', 'بازی نمی‌شود']) {
    expect(persian, `fa: ${phrase}`).toContain(phrase)
  }

  // AC-45: each Shelem term sits in the table beside the words the board uses for it.
  const rows = await page.locator('.help__vocab tbody tr').evaluateAll((trs) =>
    trs.map((tr) => ({
      term: (tr.querySelector('.help__term')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      row: (tr.textContent ?? '').replace(/\s+/g, ' '),
    })),
  )
  for (const pair of [
    ['حراج', 'پیشنهادها'],
    ['زمین', 'چهار ورق'],
    ['اعلام‌کننده', 'بالاترین پیشنهاددهنده'],
    ['پاس', 'انصراف'],
    ['رسید / نرسید', 'نتیجهٔ قرارداد'],
  ]) {
    const found = rows.find((entry) => entry.term.startsWith(pair[0] ?? '\u0000'))
    expect(found, `a ${pair[0]} row`).toBeDefined()
    expect(found?.row, `the ${pair[0]} sense`).toContain(pair[1] ?? '')
  }

  // The panel's own title is the table's word, so one thing has one name (AC-45).
  await page.getByRole('button', { name: 'بازگشت' }).click()
  await expect(page.getByTestId('menu')).toBeVisible()
})

/** The three Bidel bodies, in reading order. */
const bidelText = (page: Page): Promise<string> =>
  page.locator('#help-bidel-deal, #help-bidel-play, #help-bidel-score').allInnerTexts()
    .then((parts) => parts.join(' '))

/**
 * AC-19: Bidel's three sections say the rules this app plays — the four-hand passing cycle, the
 * 2♣ lead, the first-trick ban, hearts broken, 26 points a hand, the 100 end and the moon — in both
 * languages, and its five words sit in the one table the other games' words live in.
 */
test('the Bidel help describes the rules the app plays, in both languages (AC-19)', async ({ page }) => {
  await openHelpFromMenu(page)
  const english = (await bidelText(page)).replace(/\s+/g, ' ')
  for (const phrase of [
    'to the right on the first hand',
    'to the left on the second',
    'across the table on the third',
    'on the fourth hand nobody passes',
    'two of clubs',
    'hearts are broken',
    'queen of spades',
    '26 points',
    'shot the moon',
    'reaches −100',
  ]) {
    expect(english, `en: ${phrase}`).toContain(phrase)
  }
  // No trump, and no rule from the other two games: a Bidel reader is never taught a trump suit.
  expect(english, 'en: there is no trump').toContain('there is no trump')
  expect(english, 'en: no auction').not.toMatch(/auction|bidder|declarer|hâkem|hakem/i)

  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'فارسی' }).click()
  await page.getByRole('button', { name: 'راهنما' }).click()
  await expect(help(page)).toBeVisible()
  const persian = (await bidelText(page)).replace(/\s+/g, ' ')
  for (const phrase of [
    'به سمت راست',
    'به سمت چپ',
    'رو‌به‌رو',
    'هیچ‌کس پاس نمی‌دهد',
    '۲ گشنیز',
    'دل نشکسته',
    'بی‌بی پیک',
    '۲۶ امتیاز',
    'شلیک',
    '۱۰۰',
  ]) {
    expect(persian, `fa: ${phrase}`).toContain(phrase)
  }

  // AC-19: the five Bidel words, each with the Latin gloss the board and the reader share.
  const table = (await page.locator('.help__vocab').textContent()) ?? ''
  for (const gloss of ['Bidel', 'queen of spades', 'hearts broken', 'pass', 'shoot the moon']) {
    expect(table, `a ${gloss} row`).toContain(gloss)
  }
})

/** The three Pasur bodies, in reading order. */
const pasurText = (page: Page): Promise<string> =>
  page.locator('#help-pasur-deal, #help-pasur-play, #help-pasur-score').allInnerTexts()
    .then((parts) => parts.join(' '))

/**
 * T8: Pasur's three sections say the deal rules this app plays — four cards each and four on the
 * table, jacks off the table, numbers summing to 11, jacks/queens/kings, sur and no-sur, the deal
 * scoring, the sweep and first-to-62 — in both languages, and its four words sit in the one table.
 */
test('the Pasur help describes the rules the app plays, in both languages (T8)', async ({ page }) => {
  await openHelpFromMenu(page)
  const english = (await pasurText(page)).replace(/\s+/g, ' ')
  for (const phrase of [
    'two players with a 52-card deck',
    'four cards are dealt face up to the table',
    'goes back to the bottom of the deck',
    'five more times',
    'six waves in all',
    'values add to 11',
    'ace 1, two to ten face value',
    'when more than one subset fits you choose the one to take',
    'A jack takes every table card except queens and kings',
    'a queen takes one queen',
    'a king takes one king',
    'that clear is a sur when the card is not a jack and the deck still holds cards',
    'seven or more clubs score 7',
    'the ten of diamonds 3',
    'the two of clubs 2',
    'each ace and each jack 1',
    'Each sur adds 5',
    'does not score a sur',
    'Scores add up from deal to deal',
    'reaches 62 or more',
    'the higher total wins',
    'level totals at 62 or more play another deal',
  ]) {
    expect(english, `en: ${phrase}`).toContain(phrase)
  }
  expect(english, 'en: no rule from the other games').not.toMatch(
    /trump|auction|bidder|declarer|hâkem|hakem/i,
  )

  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'فارسی' }).click()
  await page.getByRole('button', { name: 'راهنما' }).click()
  await expect(help(page)).toBeVisible()
  const persian = (await pasurText(page)).replace(/\s+/g, ' ')
  for (const phrase of [
    'دو نفر با ۵۲ ورق',
    'چهار ورق رو‌به‌رو روی میز',
    'به ته دستهٔ ورق برمی‌گردد',
    'پنج بار دیگر',
    'شش موج',
    'به ۱۱ برسد',
    'آس ۱',
    'بیش از یک مجموعه جور باشد خودت یکی را انتخاب می‌کنی',
    'سرباز هر ورق روی میز را جز بی‌بی و شاه برمی‌دارد',
    'بی‌بی یک بی‌بی می‌برد و شاه یک شاه',
    'به شرط آنکه ورق سرباز نباشد و هنوز ورقی در دسته مانده باشد',
    'هفت گشنیز یا بیشتر ۷ امتیاز',
    'ده خشت ۳',
    'دو گشنیز ۲',
    'هر آس و هر سرباز ۱',
    'هر سور هم ۵ امتیاز',
    'سور حساب نمی‌شود',
    'امتیازها از دستی به دست دیگر جمع می‌شوند',
    'به ۶۲ یا بیشتر برسد',
    'امتیاز بیشتر برنده است',
    'اگر امتیازها در ۶۲ یا بیشتر برابر باشند یک دست دیگر بازی می‌شود',
  ]) {
    expect(persian, `fa: ${phrase}`).toContain(phrase)
  }

  // T8: the four Pasur words, each with the Latin gloss the board and the reader share.
  const rows = await page.locator('.help__vocab tbody tr').evaluateAll((trs) =>
    trs.map((tr) => ({
      term: (tr.querySelector('.help__term')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      row: (tr.textContent ?? '').replace(/\s+/g, ' '),
    })),
  )
  for (const pair of [
    ['پاسور', 'pasur'],
    ['سور', 'sur'],
    ['دسته', 'pile'],
    ['یازده', 'eleven'],
  ]) {
    const found = rows.find((entry) => entry.term === pair[0])
    expect(found, `a ${pair[0]} row`).toBeDefined()
    expect(found?.row, `the ${pair[0]} gloss`).toContain(pair[1] ?? '')
  }
})
