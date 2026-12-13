import { expect, type Page, test } from '@playwright/test'

const TABLE_VIEWPORTS = [
  { name: 'table-360x640', width: 360, height: 640 },
  { name: 'table-800x1280', width: 800, height: 1280 },
] as const

const REGIONS = [
  'table-header',
  'seat-north',
  'seat-south',
  'seat-east',
  'seat-west',
  'trick-area',
  'hand-rail',
  'scoreboard',
] as const

const TAP_MIN = 44

async function expectNoDocumentOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    vertical: document.documentElement.scrollHeight - window.innerHeight,
    horizontal: document.documentElement.scrollWidth - window.innerWidth,
  }))
  expect(overflow.vertical, 'vertical document overflow').toBeLessThanOrEqual(1)
  expect(overflow.horizontal, 'horizontal document overflow').toBeLessThanOrEqual(1)
}

async function expectRegionsPresent(page: Page) {
  for (const id of REGIONS) {
    const box = await page.getByTestId(id).boundingBox()
    expect(box?.width ?? 0, `${id} width`).toBeGreaterThan(0)
    expect(box?.height ?? 0, `${id} height`).toBeGreaterThan(0)
  }
}

/** Design brief, Table: tight diamond, <= --space-12 between facing edges, <= 260 px tall, centred. */
async function trickGeometry(page: Page) {
  return page.evaluate(() => {
    const box = (slot: string) => {
      const el = document.querySelector<HTMLElement>(`[data-slot="${slot}"]`)
      if (!el) throw new Error(`missing trick slot ${slot}`)
      return el.getBoundingClientRect()
    }
    const north = box('north')
    const east = box('east')
    const south = box('south')
    const west = box('west')
    const area = document.querySelector<HTMLElement>('[data-testid="trick-area"]')!.getBoundingClientRect()
    const left = Math.min(north.left, east.left, south.left, west.left)
    const right = Math.max(north.right, east.right, south.right, west.right)
    return {
      gapNS: south.top - north.bottom,
      gapWE: east.left - west.right,
      height: Math.max(north.bottom, south.bottom, east.bottom, west.bottom) - Math.min(north.top, south.top, east.top, west.top),
      clusterCentre: (left + right) / 2,
      areaCentre: area.left + area.width / 2,
      northAboveSouth: north.top < south.top,
      eastRightOfWest: east.left > west.left,
    }
  })
}

/** Empty trick state: one faint outline on the cluster, transparent card slots. */
async function trickChrome(page: Page) {
  return page.evaluate(() => {
    const cluster = document.querySelector<HTMLElement>('.trick-area__cluster')!
    const outline = getComputedStyle(cluster, '::before')
    const slot = getComputedStyle(document.querySelector<HTMLElement>('[data-slot="north"]')!)
    return {
      outlineWidth: outline.borderTopWidth,
      outlineStyle: outline.borderTopStyle,
      outlineRadius: outline.borderTopLeftRadius,
      cardRadius: getComputedStyle(document.documentElement).getPropertyValue('--radius-card').trim(),
      slotBorder: slot.borderTopWidth,
      slotFill: slot.backgroundColor,
    }
  })
}

async function headerGeometry(page: Page) {
  return page.evaluate(() => {
    const board = document.querySelector<HTMLElement>('[data-testid="table"]')!.getBoundingClientRect()
    const title = document.querySelector<HTMLElement>('.header__title')!.getBoundingClientRect()
    const score = document.querySelector<HTMLElement>('[data-testid="scoreboard"]')!
    const scoreBox = score.getBoundingClientRect()
    const scoreStyle = getComputedStyle(score)
    return {
      titleCentre: title.left + title.width / 2,
      boardCentre: board.left + board.width / 2,
      gap: scoreBox.left - title.right,
      scoreInsideHeader: document.querySelector('[data-testid="table-header"]')!.contains(score),
      scoreText: score.textContent ?? '',
      scoreTag: score.tagName,
      scoreTabIndex: score.getAttribute('tabindex'),
      scoreBorder: scoreStyle.borderTopWidth,
      scoreFill: scoreStyle.backgroundColor,
    }
  })
}

async function teamDots(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid^="seat-"] .seat__dot')].map((dot) => {
      const style = getComputedStyle(dot)
      return {
        seat: dot.closest<HTMLElement>('[data-testid^="seat-"]')!.getAttribute('data-testid'),
        own: dot.getAttribute('data-own'),
        filled: style.backgroundColor !== 'rgba(0, 0, 0, 0)',
        ring: style.borderTopWidth,
      }
    }),
  )
}

async function undersizedTargets(page: Page) {
  return page.evaluate((min) => {
    const targets = document.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])',
    )
    return [...targets]
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.width < min || box.height < min)
      .map(({ element, box }) => `${element.textContent?.trim() ?? element.tagName}: ${box.width}x${box.height}`)
  }, TAP_MIN)
}

for (const viewport of TABLE_VIEWPORTS) {
  test(`table shell fits ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('/#/table')
    await expect(page.getByTestId('table')).toBeVisible()

    await expectRegionsPresent(page)
    await expectNoDocumentOverflow(page)
    expect(await undersizedTargets(page)).toEqual([])

    const trick = await trickGeometry(page)
    expect(trick.northAboveSouth, 'north slot above south slot').toBe(true)
    expect(trick.eastRightOfWest, 'east slot right of west slot').toBe(true)
    expect(trick.gapNS, 'north-south card gap').toBeLessThanOrEqual(12)
    expect(trick.gapWE, 'west-east card gap').toBeLessThanOrEqual(12)
    expect(trick.height, 'trick cluster height').toBeLessThanOrEqual(260)
    expect(Math.abs(trick.clusterCentre - trick.areaCentre), 'trick cluster centred').toBeLessThan(1)

    const chrome = await trickChrome(page)
    expect(chrome.outlineWidth, 'empty trick outline width').toBe('1px')
    expect(chrome.outlineStyle, 'empty trick outline is dashed').toBe('dashed')
    expect(chrome.outlineRadius, 'empty outline uses the card radius').toBe(chrome.cardRadius)
    expect(chrome.slotBorder, 'empty trick slots have no border').toBe('0px')
    expect(chrome.slotFill, 'empty trick slots have no fill').toBe('rgba(0, 0, 0, 0)')

    const header = await headerGeometry(page)
    expect(header.scoreInsideHeader, 'scoreboard lives in the header').toBe(true)
    expect(Math.abs(header.titleCentre - header.boardCentre), 'header title centred').toBeLessThan(1)
    expect(header.gap, 'gap between header title and score').toBeGreaterThan(0)
    expect(header.scoreText, 'score separator is an en dash with thin spaces').toContain('\u2009\u2013\u2009')
    // A score is not a control: plain text, no pill chrome, out of the tab order.
    expect(header.scoreTag, 'score is a paragraph, not a control').toBe('P')
    expect(header.scoreTabIndex, 'score carries no tabindex').toBeNull()
    expect(header.scoreBorder, 'score has no border').toBe('0px')
    expect(header.scoreFill, 'score has no fill').toBe('rgba(0, 0, 0, 0)')

    for (let press = 0; press < 3; press += 1) await page.keyboard.press('Tab')
    const scoreFocused = await page.evaluate(() =>
      document.querySelector<HTMLElement>('[data-testid="scoreboard"]')!.contains(document.activeElement),
    )
    expect(scoreFocused, 'score is never reached by Tab').toBe(false)

    const dots = await teamDots(page)
    expect(dots).toEqual([
      { seat: 'seat-north', own: 'true', filled: true, ring: '2px' },
      { seat: 'seat-west', own: 'false', filled: false, ring: '2px' },
      { seat: 'seat-east', own: 'false', filled: false, ring: '2px' },
      { seat: 'seat-south', own: 'true', filled: true, ring: '2px' },
    ])

    await page.screenshot({ path: `e2e/__screenshots__/${viewport.name}.png` })
  })
}

test('menu shell fits 360x640 with full-size targets', async ({ page }) => {
  await page.goto('/#/menu')
  await expect(page.getByTestId('menu')).toBeVisible()

  await expectNoDocumentOverflow(page)
  expect(await undersizedTargets(page)).toEqual([])

  await expect(page.getByRole('group', { name: 'Language' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'English' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'فارسی' })).toBeVisible()

  // Equal weight: the two states differ in colour and underline only.
  const languages = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.lang__option')].map((option) => {
      const style = getComputedStyle(option)
      const box = option.getBoundingClientRect()
      return {
        size: style.fontSize,
        weight: style.fontWeight,
        width: box.width,
        height: box.height,
        active: option.getAttribute('aria-pressed'),
      }
    }),
  )
  expect(languages).toHaveLength(2)
  for (const option of languages) {
    expect(option.size, 'language option size').toBe(languages[0]?.size)
    expect(option.weight, 'language option weight').toBe(languages[0]?.weight)
    expect(option.width, 'language option width').toBe(languages[0]?.width)
    expect(option.height).toBeGreaterThanOrEqual(TAP_MIN)
  }
  expect(languages.filter((option) => option.active === 'true')).toHaveLength(1)

  await expect(page.getByRole('button', { name: 'Help' })).toBeVisible()

  await page.screenshot({ path: 'e2e/__screenshots__/menu-360x640.png' })
})
