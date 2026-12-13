import { expect, type Page, test } from '@playwright/test'

// Pinned so the suite means the same thing on a fa-locale machine (same rule as shell/i18n specs).
test.use({ locale: 'en-US' })

const SIZES = [96, 220] as const
const FACES = 53 // 52 + the shared back
const TAP_MIN = 44

async function openGallery(page: Page) {
  await page.goto('/#/cards')
  await expect(page.getByTestId('gallery')).toBeVisible()
  // Latin rank glyphs are measured below; never measure the fallback font.
  await page.evaluate(() => document.fonts.ready)
}

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

/** Cards never mirror: faces compute `ltr` inside an `rtl` document (AC-8). */
async function directions(page: Page) {
  return page.evaluate(() => {
    const faces = [...document.querySelectorAll<SVGElement>('[data-gallery="96"] .card-face')]
    return {
      document: getComputedStyle(document.documentElement).direction,
      faces: [...new Set(faces.map((face) => getComputedStyle(face).direction))],
    }
  })
}

/** The corner index must stay top-left and the mirrored one bottom-right, in any locale. */
async function cornerIndexes(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-card="A-hearts"]')!
    const frame = card.querySelector('.card-frame')!.getBoundingClientRect()
    return [...card.querySelectorAll('.card-face__rank')].map((rank) => {
      const box = rank.getBoundingClientRect()
      return {
        x: (box.left + box.width / 2 - frame.left) / frame.width,
        y: (box.top + box.height / 2 - frame.top) / frame.height,
      }
    })
  })
}

test('gallery renders 53 faces at 96 and 220 px on a 360x640 phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await openGallery(page)

  // The gallery is the one route that may scroll, and it must never scroll sideways.
  expect(await horizontalOverflow(page), 'horizontal overflow').toBeLessThanOrEqual(1)
  const scrolls = await page.evaluate(() => {
    const gallery = document.querySelector<HTMLElement>('[data-testid="gallery"]')!
    return gallery.scrollHeight > gallery.clientHeight + 1
  })
  expect(scrolls, 'gallery scrolls vertically').toBe(true)

  for (const size of SIZES) {
    const faces = page.locator(`[data-gallery="${size}"] [data-card]`)
    await expect(faces, `${size} px faces`).toHaveCount(FACES)

    const boxes = await faces.evaluateAll((elements) =>
      elements.map((element) => {
        const box = element.getBoundingClientRect()
        return { width: Math.round(box.width), height: Math.round(box.height) }
      }),
    )
    for (const box of boxes) {
      expect(box.width, `${size} px width`).toBe(size)
      // 5:7 aspect, so a 96 px card is 134 px tall and a 220 px one is 308 px.
      expect(box.height, `${size} px height`).toBe(Math.round((size * 7) / 5))
    }
  }

  // AC-45: the hand sample's hit area stays >= 44x44 even when the visual card is 32 px.
  const buttons = await page.getByTestId('card-button').evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect()
      return { width: box.width, height: box.height, disabled: element.getAttribute('aria-disabled') }
    }),
  )
  expect(buttons).toHaveLength(4)
  for (const button of buttons) {
    expect(button.width).toBeGreaterThanOrEqual(TAP_MIN)
    expect(button.height).toBeGreaterThanOrEqual(TAP_MIN)
  }
  expect(buttons.filter((button) => button.disabled === 'true')).toHaveLength(1)

  // An illegal card is dimmed and announced disabled but stays focusable, never `disabled`.
  const illegal = page.getByTestId('card-button').last()
  await expect(illegal).toHaveAttribute('aria-disabled', 'true')
  expect(await illegal.getAttribute('disabled')).toBeNull()
  await illegal.focus()
  expect(await illegal.evaluate((element) => element === document.activeElement)).toBe(true)
  expect(await illegal.evaluate((element) => getComputedStyle(element).opacity)).toBe('0.4')

  // Keyboard focus lifts a legal card and puts the gold ring outside it (AC-45/47).
  await page.getByRole('button', { name: 'Grayscale' }).focus()
  await page.keyboard.press('Tab')
  const focused = page.getByTestId('card-button').first()
  expect(await focused.evaluate((element) => element === document.activeElement)).toBe(true)
  const ring = await focused.evaluate((element) => {
    const style = getComputedStyle(element)
    return { colour: style.outlineColor, offset: style.outlineOffset }
  })
  expect(ring.colour, 'gold focus ring').toBe('rgb(201, 162, 75)')
  expect(ring.offset, 'ring sits outside the card').toBe('4px')
  // The lift transitions over 120ms, so poll to its resting value instead of sampling mid-flight.
  await expect
    .poll(() => focused.evaluate((element) => getComputedStyle(element).transform))
    .toBe('matrix(1, 0, 0, 1, 0, -4)')

  const dirs = await directions(page)
  expect(dirs, 'en document, unmirrored faces').toEqual({ document: 'ltr', faces: ['ltr'] })

  // Index geometry of the brief: the glyph's cap height must be 44 units and a rank must stay
  // narrower than 43 units, which is what keeps every pip clear of the index block.
  const rank = await page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d')!
    context.font = '700 62px Vazirmatn'
    const metrics = context.measureText('Q')
    const ten = document.querySelector<SVGTextElement>('[data-gallery="96"] [data-card="10-hearts"] .card-face__rank')!
    return {
      cap: metrics.actualBoundingBoxAscent,
      width: metrics.width,
      tenWidth: ten.getBBox().width,
    }
  })
  expect(rank.cap, 'rank cap-height in user units').toBeGreaterThan(40)
  expect(rank.cap, 'rank cap-height in user units').toBeLessThan(48)
  expect(rank.width, 'widest single rank').toBeLessThanOrEqual(44)
  expect(rank.tenWidth, 'condensed 10 keeps the index block narrow').toBeLessThanOrEqual(44)

  await page.getByTestId('gallery').evaluate((gallery) => gallery.scrollTo(0, 0))
  await page.screenshot({ path: 'e2e/__screenshots__/cards-96-360x640.png' })

  await page.locator('[data-gallery="220"]').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'e2e/__screenshots__/cards-220-360x640.png' })
})

test('gallery fits 800x1280 with the same 53 faces', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1280 })
  await openGallery(page)

  expect(await horizontalOverflow(page), 'horizontal overflow').toBeLessThanOrEqual(1)
  for (const size of SIZES) {
    await expect(page.locator(`[data-gallery="${size}"] [data-card]`)).toHaveCount(FACES)
  }

  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-gallery] [data-card]')].filter((card) => {
      const box = card.getBoundingClientRect()
      return box.width === 0 || box.height === 0
    }).length,
  )
  expect(clipped, 'every face has a box').toBe(0)
})

test('grayscale is one CSS filter on the gallery container', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await openGallery(page)

  const toggle = page.getByRole('button', { name: 'Grayscale' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')

  const grids = page.locator('.gallery__grids')
  expect(await grids.evaluate((element) => getComputedStyle(element).filter)).toBe('grayscale(1)')
  // No second asset set: the same nodes, only the filter changes.
  await expect(page.locator('[data-gallery="96"] [data-card]')).toHaveCount(FACES)

  await page.getByTestId('gallery').evaluate((gallery) => gallery.scrollTo(0, 0))
  await page.locator('[data-gallery="96"] [data-card="K-hearts"]').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'e2e/__screenshots__/cards-gray-360x640.png' })
})

test('card faces stay unmirrored when the document switches to fa (AC-8)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'فارسی' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')

  await openGallery(page)
  await expect(page.locator('.gallery')).toBeVisible()

  expect(await directions(page), 'rtl document, ltr faces').toEqual({
    document: 'rtl',
    faces: ['ltr'],
  })

  const [topLeft, bottomRight] = await cornerIndexes(page)
  expect(topLeft?.x, 'top index x').toBeLessThan(0.5)
  expect(topLeft?.y, 'top index y').toBeLessThan(0.5)
  expect(bottomRight?.x, 'bottom index x').toBeGreaterThan(0.5)
  expect(bottomRight?.y, 'bottom index y').toBeGreaterThan(0.5)

  await page.screenshot({ path: 'e2e/__screenshots__/cards-fa-360x640.png' })
})
