import { expect, type Page, test } from '@playwright/test'

// ?think=0 skips the bot presentation delay (src/game/think.ts documents it as the e2e hook): this
// spec plays whole hands headlessly, so the 350–1500 ms between moves would make it minutes long.
// Everything else is the real app over the real Rust engine.
const EASY_MATCH = '/?think=0#/menu'

/** One global engine per dev server, so this file runs as one test to keep its match uncontested. */
test.describe.configure({ mode: 'serial' })
// Above the sum of this file's inner budgets (30 s + 120 s + 90 s + 90 s), so only a real hang fails.
test.setTimeout(360_000)

type Board = 'trump' | 'hand_complete' | 'match_complete' | 'idle'

async function boardState(page: Page): Promise<Board> {
  if (await page.getByTestId('match-end').isVisible()) return 'match_complete'
  if (await page.getByTestId('hand-summary').isVisible()) return 'hand_complete'
  if (await page.getByTestId('trump-choose').isVisible()) return 'trump'
  return 'idle'
}

/**
 * Plays one move, dispatched on the DOM rather than by pointer. The board re-renders on every
 * engine answer, which outruns Playwright's "stable element" wait; the shell spec covers pointer
 * geometry, this one covers the match flow. The engine still decides what is playable.
 *
 * It never begins the next hand: a click issued a few milliseconds after a board check can outrun
 * that check and skip a summary the loop was about to observe.
 */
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
    const state = await boardState(page)
    if (state === stop) return true
    if (state === 'hand_complete') {
      // The summary is one state, not a dead end: step past it deliberately, from this decision.
      await page.evaluate(() => {
        document.querySelector<HTMLButtonElement>('[data-testid="begin-next-hand"]')?.click()
      })
    } else {
      await playOneMove(page)
    }
    await page.waitForTimeout(15)
  }
  return (await boardState(page)) === stop
}

/**
 * The exposed width of each fanned card, measured from the rendered rects (not from the constants):
 * every card but the last is overlapped by the next, and its strip is the only part a finger hits.
 * Returns null until all thirteen cards are dealt (the trump call adds the last eight).
 */
async function cardStrips(page: Page): Promise<number[] | null> {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-testid="card-button"]')]
    if (cards.length !== 13) return null
    const rects = cards
      .map((card) => card.getBoundingClientRect())
      .sort((left, right) => left.x - right.x)
    return rects.map((rect, index) =>
      index === rects.length - 1 ? rect.width : (rects[index + 1]?.x ?? rect.x) - rect.x,
    )
  })
}

async function waitForThirteen(page: Page): Promise<number[]> {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const strips = await cardStrips(page)
    if (strips !== null) return strips
    await playOneMove(page)
    await page.waitForTimeout(15)
  }
  throw new Error('thirteen cards never reached the hand rail')
}

/**
 * AC-23 at pointer level: a real tap on the visible strip of an illegal card must change nothing,
 * and the next tap on a legal card must move the view on. `data-seq` is a test hook, not content.
 * Loops forward until a turn holds both an illegal and a legal card.
 */
async function illegalTapIsInert(page: Page): Promise<{ before: number; afterIllegal: number; afterLegal: number }> {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    const taps = await page.evaluate(() => {
      const table = document.querySelector('[data-testid="table"]')
      const seq = table?.getAttribute('data-seq') ?? ''
      const cards = [...document.querySelectorAll('[data-testid="card-button"]')]
        .map((card) => ({ legal: card.getAttribute('data-legal') === 'true', rect: card.getBoundingClientRect() }))
        .sort((left, right) => left.rect.x - right.rect.x)
      const spot = (rect: DOMRect): { x: number; y: number; width: number } => ({
        // 12 px into the card: inside its exposed strip, which is at least 24 px at thirteen cards.
        x: rect.x + Math.min(12, rect.width / 2),
        y: rect.y + rect.height / 2,
        width: rect.width,
      })
      const illegal = cards.find((card) => !card.legal)
      const legal = cards.find((card) => card.legal)
      if (illegal === undefined || legal === undefined) return null
      return { seq: Number(seq), illegal: spot(illegal.rect), legal: spot(legal.rect) }
    })
    if (taps !== null) {
      await page.mouse.click(taps.illegal.x, taps.illegal.y)
      // The engine answers a legal move immediately, so a quiet quarter second is a real refusal.
      await page.waitForTimeout(250)
      const afterIllegal = await page.evaluate(() =>
        Number(document.querySelector('[data-testid="table"]')?.getAttribute('data-seq')),
      )
      if (afterIllegal !== taps.seq) return { before: taps.seq, afterIllegal, afterLegal: afterIllegal }
      await page.mouse.click(taps.legal.x, taps.legal.y)
      await expect
        .poll(
          async () =>
            page.evaluate(() =>
              Number(document.querySelector('[data-testid="table"]')?.getAttribute('data-seq')),
            ),
          { timeout: 5000 },
        )
        .toBeGreaterThan(taps.seq)
      const afterLegal = await page.evaluate(() =>
        Number(document.querySelector('[data-testid="table"]')?.getAttribute('data-seq')),
      )
      return { before: taps.seq, afterIllegal, afterLegal }
    }
    await playOneMove(page)
    await page.waitForTimeout(15)
  }
  throw new Error('no turn offered both an illegal and a legal card')
}

test('an easy match plays from the menu to its end screen (AC-15, AC-19, AC-22, AC-25)', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    // `index.html` declares no favicon, so the browser's /favicon.ico 404 is not a match failure.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      errors.push(message.text())
    }
  })

  await page.goto(EASY_MATCH)
  await page.getByRole('group', { name: 'Difficulty' }).getByRole('button', { name: 'Easy' }).click()
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect(page.getByTestId('table-header')).toContainText('Easy')

  const handStart = Date.now()
  const handDone = await playUntil(page, 'hand_complete', 120_000)
  console.log(`first hand to hand_complete: ${Date.now() - handStart} ms`)
  expect(handDone, 'one full hand reaches hand_complete').toBe(true)

  // AC-19/AC-20: the summary reports the finished hand, and trump is pinned in the table centre.
  await expect(page.getByTestId('hand-summary-rows')).toBeVisible()
  await expect(page.getByTestId('trump-pill')).toBeVisible()

  // The next hand deals: the summary goes, a fresh hand arrives under the same match.
  await page.getByTestId('begin-next-hand').evaluate((element) => (element as HTMLElement).click())
  await expect(page.getByTestId('hand-summary')).toBeHidden()
  await expect(page.getByTestId('table')).toContainText('Hand 2')
  // Hokm deals five cards before the trump call and the other eight after it, so any count is legal.
  await expect(page.getByTestId('hand-rail').getByTestId('card-button').first()).toBeVisible()

  // Thirteen cards arrive once the trump is called; the fan must fit the board without a scroll and
  // every overlapped card must expose at least 24 px of itself (WCAG 2.2 AA 2.5.8).
  const strips = await waitForThirteen(page)
  expect(strips, 'thirteen cards, one strip each').toHaveLength(13)
  expect(Math.min(...strips.slice(0, -1)), 'exposed strip of an overlapped card').toBeGreaterThanOrEqual(24)
  console.log(`13-card fan: narrowest strip ${Math.min(...strips.slice(0, -1))} px, last ${strips.at(-1)} px`)
  await page.screenshot({ path: 'e2e/__screenshots__/match-hand-360x640.png' })
  const overflow = await page.evaluate(() => ({
    vertical: document.documentElement.scrollHeight - window.innerHeight,
    horizontal: document.documentElement.scrollWidth - window.innerWidth,
  }))
  expect(overflow.vertical, 'no vertical document overflow').toBeLessThanOrEqual(1)
  expect(overflow.horizontal, 'no horizontal document overflow').toBeLessThanOrEqual(1)

  const taps = await illegalTapIsInert(page)
  expect(taps.afterIllegal, 'an illegal tap leaves the view untouched').toBe(taps.before)
  expect(taps.afterLegal, 'a legal tap moves the view on').toBeGreaterThan(taps.afterIllegal)

  const matchStart = Date.now()
  const matchDone = await playUntil(page, 'match_complete', 90_000)
  console.log(`match from hand 2 to match_complete: ${Date.now() - matchStart} ms`)
  expect(matchDone, 'a 7-point match finishes inside the 90 s budget').toBe(true)

  // AC-22: winner, final score, the winning hand, and the way back.
  await expect(page.getByTestId('match-end')).toBeVisible()
  await expect(page.getByTestId('play-again')).toBeVisible()
  await page.screenshot({ path: 'e2e/__screenshots__/match-end-360x640.png' })

  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByTestId('menu')).toBeVisible()
  expect(errors, 'no console or page errors during a whole match').toEqual([])
})

interface WireAnswer {
  view: { seq: number }
  bot: { action: Record<string, unknown> } | null
}

/** The dev bridge directly: a second client that can move the engine while the board is off screen. */
async function bridge(page: Page, body: Record<string, unknown>): Promise<WireAnswer> {
  const response = await page.request.post('/__engine', { data: body })
  return (await response.json()) as WireAnswer
}

/**
 * A. The freeze, reproduced. The old bot loop returned silently when its `bot_turn` answer carried a
 * newer `seq` than its view, so a match whose engine had moved on (`aborted act`, or a move made
 * while the board was off screen) left every seat waiting for ever. The rule now: the engine's view
 * always wins. Default think time, real Pause → Menu → Resume, plus one engine move made behind the
 * UI's back so the desync is deterministic rather than a race the test hopes to hit.
 */
test('leaving the board while a bot thinks never wedges the match', async ({ page }) => {
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()

  // Get past our own turn (trump call or a card) so the engine sits on a bot.
  await expect
    .poll(
      async () => {
        await playOneMove(page)
        return (await bridge(page, { type: 'bot_turn' })).bot !== null
      },
      { timeout: 30_000 },
    )
    .toBe(true)

  const seqBefore = Number(await page.getByTestId('table').getAttribute('data-seq'))
  await page.getByTestId('pause').click()
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByTestId('menu')).toBeVisible()

  // E: the live match is offered back, and starting a new one is the labelled second choice.
  await expect(page.getByRole('button', { name: 'Resume match' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New match' })).toBeVisible()

  const asked = await bridge(page, { type: 'bot_turn' })
  if (asked.bot !== null) {
    await bridge(page, { type: 'act', seq: asked.view.seq, action: asked.bot.action })
  }

  const resumed = Date.now()
  await page.getByRole('button', { name: 'Resume match' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect
    .poll(
      async () => Number(await page.getByTestId('table').getAttribute('data-seq')),
      { timeout: 10_000 },
    )
    .toBeGreaterThan(seqBefore)
  console.log(`freeze regression: the board recovered in ${Date.now() - resumed} ms`)
})
