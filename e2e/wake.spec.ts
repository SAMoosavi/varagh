import { expect, type Page, test } from '@playwright/test'

test.setTimeout(120_000)

// The dev server holds one engine per bridge path, so this file plays its match on `/__engine2`
// and never resets the serial match spec's match mid-hand. The rewritten URLs are recorded so a
// test can prove the isolation instead of assuming the route still matches.
type WithEngineUrls = Page & { __engineUrls?: string[] }

test.beforeEach(async ({ page }) => {
  const urls: string[] = ((page as WithEngineUrls).__engineUrls = [])
  await page.route('**/__engine', (route) => {
    const url = route.request().url().replace('/__engine', '/__engine2')
    urls.push(url)
    return route.continue({ url })
  })
})

const EASY_MATCH = '/?think=0#/menu'

interface WakeCalls {
  requested: number
  released: number
  types: string[]
  rejected: boolean
}

type WakeWindow = Window & { __wake: WakeCalls }

/**
 * Replaces `navigator.wakeLock` before the app loads. 'grant' answers every request with a sentinel
 * whose `release()` is counted; 'reject' fails the way a browser does without a user gesture.
 */
async function stubWakeLock(page: Page, mode: 'grant' | 'reject'): Promise<void> {
  await page.addInitScript((reject: boolean) => {
    const calls = { requested: 0, released: 0, types: [] as string[], rejected: false }
    ;(window as unknown as { __wake: WakeCalls }).__wake = calls
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async (type: string) => {
          calls.requested += 1
          calls.types.push(type)
          if (reject) {
            calls.rejected = true
            throw new DOMException('denied', 'NotAllowedError')
          }
          return {
            release: async () => {
              calls.released += 1
            },
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
          }
        },
      },
    })
  }, mode === 'reject')
}

const calls = async (page: Page): Promise<WakeCalls> =>
  page.evaluate(() => (window as unknown as WakeWindow).__wake)

const startMatch = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
}

test('a live hand takes the wake lock once and releases it on the way to the menu (AC-38, AC-39)', async ({
  page,
}) => {
  await stubWakeLock(page, 'grant')
  await page.goto(EASY_MATCH)
  await startMatch(page)

  await expect.poll(async () => (await calls(page)).requested).toBe(1)
  expect((await calls(page)).types, 'the screen lock is requested').toEqual(['screen'])
  console.log(`wake lock on a live hand: ${JSON.stringify(await calls(page))}`)

  // The trump call, the tricks and the summary are one live stretch: no second request.
  await page.waitForTimeout(400)
  expect((await calls(page)).requested, 'one lock for one hand').toBe(1)

  // A paused sheet sits over the board, so the hand is still on screen.
  await page.getByTestId('pause').click()
  await page.waitForTimeout(100)
  expect((await calls(page)).released, 'a paused sheet keeps the screen on').toBe(0)

  // Help is another screen, not the board: the lock goes, and Back to the live hand takes it again.
  await page.getByRole('button', { name: 'Help' }).click()
  await expect.poll(async () => (await calls(page)).released).toBe(1)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect.poll(async () => (await calls(page)).requested).toBe(2)
  console.log(`wake lock after Help: ${JSON.stringify(await calls(page))}`)

  await page.getByTestId('pause').click()
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByTestId('menu')).toBeVisible()
  await expect.poll(async () => (await calls(page)).released).toBe(2)
  await page.waitForTimeout(200)
  expect((await calls(page)).requested, 'leaving the board does not take a new lock').toBe(2)
  console.log(`wake lock on the menu: ${JSON.stringify(await calls(page))}`)

  // Back to the still-live hand: the lock is taken again.
  await page.getByRole('button', { name: 'Resume match' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect.poll(async () => (await calls(page)).requested).toBe(3)
  console.log(`wake lock after resuming: ${JSON.stringify(await calls(page))}`)
})

test('hiding the tab releases the lock and showing it again re-acquires it (AC-39)', async ({ page }) => {
  await stubWakeLock(page, 'grant')
  await page.goto(EASY_MATCH)
  await startMatch(page)
  await expect.poll(async () => (await calls(page)).requested).toBe(1)

  // Isolation, asserted: every engine call went to the second bridge path.
  const urls = (page as WithEngineUrls).__engineUrls ?? []
  expect(urls.length, 'the wake spec played on its own bridge').toBeGreaterThan(0)
  expect(
    urls.every((url) => url.includes('/__engine2')),
    'every engine request went to /__engine2',
  ).toBe(true)

  const visibility = async (state: 'hidden' | 'visible'): Promise<void> => {
    await page.evaluate((next: string) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  }

  await visibility('hidden')
  await expect.poll(async () => (await calls(page)).released).toBe(1)
  console.log(`wake lock while hidden: ${JSON.stringify(await calls(page))}`)

  await visibility('visible')
  await expect.poll(async () => (await calls(page)).requested).toBe(2)
  console.log(`wake lock back on screen: ${JSON.stringify(await calls(page))}`)
})

test('a denied wake lock request leaves the hand playable to its summary (AC-39)', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      errors.push(message.text())
    }
  })

  await stubWakeLock(page, 'reject')
  await page.goto(EASY_MATCH)
  await startMatch(page)
  await expect.poll(async () => (await calls(page)).rejected).toBe(true)

  expect(await playUntil(page, 'hand_complete', 90_000), 'the hand still completes').toBe(true)
  await expect(page.getByTestId('hand-summary')).toBeVisible()
  // The refusal stayed inside the wake-lock module: no error reached the player.
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(errors, 'no page or console error from the denied request').toEqual([])
})

type Board = 'hand_complete' | 'idle'

async function boardState(page: Page): Promise<Board> {
  if (await page.getByTestId('hand-summary').isVisible()) return 'hand_complete'
  return 'idle'
}

/** Plays one move by dispatching on the DOM: the board re-renders faster than a pointer can settle. */
async function playOneMove(page: Page): Promise<void> {
  await page.evaluate(() => {
    const button = (selector: string): HTMLButtonElement | null =>
      document.querySelector<HTMLButtonElement>(selector)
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
    if ((await boardState(page)) === stop) return true
    await playOneMove(page)
    await page.waitForTimeout(15)
  }
  return (await boardState(page)) === stop
}
