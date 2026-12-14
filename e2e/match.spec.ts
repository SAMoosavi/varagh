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

/** True when the human (always south) may play a card now: a dealt rail and the turn ring on us. */
async function ourTurnWithCards(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.querySelectorAll('[data-testid="card-button"]').length > 0 &&
      document.querySelector('[data-testid="seat-south"][data-active="true"]') !== null,
  )
}

/** Any of the three bot seats holds the turn. */
async function botTurn(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    ['west', 'north', 'east'].some(
      (seat) => document.querySelector(`[data-testid="seat-${seat}"][data-active="true"]`) !== null,
    ),
  )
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
  const deadline = Date.now() + 120_000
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

  // AC-19/AC-20: the summary reports the finished hand; the trump pill belongs to a live hand,
  // so it is gone under the summary (T11).
  await expect(page.getByTestId('hand-summary-rows')).toBeVisible()
  await expect(page.getByTestId('trump-pill')).toHaveCount(0)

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
  // The trump pill is above the cluster during a live hand, never on a played card (T11).
  await expect(page.getByTestId('trump-pill')).toBeVisible()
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
  const matchDone = await playUntil(page, 'match_complete', 120_000)
  console.log(`match from hand 2 to match_complete: ${Date.now() - matchStart} ms`)
  expect(matchDone, 'a 7-point match finishes inside the 90 s budget').toBe(true)

  // AC-22: winner, final score, the winning hand, and the way back.
  await expect(page.getByTestId('match-end')).toBeVisible()
  await expect(page.getByTestId('play-again')).toBeVisible()
  await page.screenshot({ path: 'e2e/__screenshots__/match-end-360x640.png' })

  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByTestId('menu')).toBeVisible()
  // A finished match is not resumed: the primary action is Play again, not "Resume match".
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume match' })).toHaveCount(0)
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

// -------------------------------------------------------------------------------------------------
// T11: the trick hold, the trump sheet, the live region and the bot think time.

type WindowWithProbe = Window & {
  __ticks: Array<[number, number]>
  __shiftTotal: number
  __said: string[]
  __violations: number
}

/** Records the trick card count transitions and CLS (observer only: layout-shift is not in the timeline). */
async function startProbes(page: Page): Promise<void> {
  await page.evaluate(() => {
    const probe = window as unknown as WindowWithProbe
    probe.__ticks = []
    probe.__shiftTotal = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean }
        if (!shift.hadRecentInput) probe.__shiftTotal += shift.value
      }
    }).observe({ type: 'layout-shift' })
    probe.__violations = 0
    const count = (): number => document.querySelectorAll('.trick-area__slot .card-frame').length
    let last = count()
    const tick = (): void => {
      const next = count()
      // AC-33: the hand summary must never enter the rail while the finished trick is still held,
      // because the panel would shrink the trick row and move the cards the player is reading.
      if (next === 4 && document.querySelector('[data-testid="hand-summary"]') !== null) {
        probe.__violations += 1
      }
      if (next !== last) {
        probe.__ticks.push([Math.round(performance.now()), next])
        last = next
      }
      requestAnimationFrame(tick)
    }
    tick()
  })
}

/** Plays headlessly until four cards sit on the table; returns the outlined winner slot, if any. */
async function playToFour(page: Page): Promise<string | null> {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const seen = await page.evaluate(() => ({
      count: document.querySelectorAll('.trick-area__slot .card-frame').length,
      winner: document.querySelector('[data-winner="true"]')?.getAttribute('data-slot') ?? null,
    }))
    if (seen.count === 4) return seen.winner
    await playOneMove(page)
    await page.waitForTimeout(15)
  }
  const board = await page.evaluate(() => ({
    seq: document.querySelector('[data-testid="table"]')?.getAttribute('data-seq'),
    cards: document.querySelectorAll('.trick-area__slot .card-frame').length,
    hand: document.querySelectorAll('[data-testid="card-button"]').length,
    summary: document.querySelector('[data-testid="hand-summary"]') !== null,
    status: document.querySelector('[role="status"]')?.textContent ?? '',
  }))
  throw new Error(`four cards never met on the table: ${JSON.stringify(board)}`)
}

/**
 * Time the rendered four-card frame stayed up, in ms. The next frame is usually the next trick's
 * first card rather than zero: with `?think=0` the bot answers in the same tick the hold ends, so
 * the measurement is "four cards" to "anything else", not "four cards" to "empty".
 */
async function heldMs(page: Page): Promise<{ held: number; after: number } | null> {
  return page.evaluate(() => {
    const ticks = (window as unknown as WindowWithProbe).__ticks
    const four = ticks.findIndex((tick) => tick[1] === 4)
    if (four < 0) return null
    const after = ticks[four + 1]
    if (after === undefined) return null
    return { held: after[0] - (ticks[four]?.[0] ?? 0), after: after[1] }
  })
}

/** A screenshot with the colours removed, so trump must read as glyph + word (AC-37, AC-49). */
async function grayscaleShot(page: Page, path: string): Promise<void> {
  const style = await page.addStyleTag({ content: '.app-shell { filter: grayscale(1); }' })
  await page.screenshot({ path })
  await style.evaluate((node) => node.parentNode?.removeChild(node))
}

/** Records every distinct status-region sentence, so a transient one is not missed (AC-48). */
async function recordAnnouncements(page: Page): Promise<void> {
  await page.evaluate(() => {
    const probe = window as unknown as WindowWithProbe
    probe.__said = []
    const region = document.querySelector('[role="status"]')
    if (region === null) return
    new MutationObserver(() => {
      const said = region.textContent ?? ''
      if (said !== '' && probe.__said.at(-1) !== said) probe.__said.push(said)
    }).observe(region, { childList: true, characterData: true, subtree: true })
  })
}

/** Starts a match and plays until the hākem's trump sheet is on screen; hākem is random. */
async function reachTrumpSheet(page: Page): Promise<boolean> {
  // The deal, or 'no-board' off the board. A new match reaches the board a frame after the route
  // changes, so the previous match's trump sheet is briefly on screen: comparing the deal is what
  // tells the stale view from the fresh one.
  const deal = (): Promise<string> =>
    page.evaluate(() => {
      const rail = document.querySelector('[data-testid="hand-rail"]')
      if (rail === null) return 'no-board'
      return [...rail.querySelectorAll('[data-testid="card-button"]')]
        .map((card) => card.getAttribute('aria-label'))
        .join(',')
    })

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const previous = await deal()
    await page.evaluate(() => {
      window.location.hash = '#/menu'
    })
    await page.waitForTimeout(120)
    const fresh = page.getByRole('button', { name: /^(New match|بازی جدید)$/ })
    if ((await fresh.count()) > 0) await fresh.click()
    else await page.getByRole('button', { name: /^(Play|بازی)$/ }).click()
    try {
      await expect
        .poll(async () => {
          const current = await deal()
          return current === 'no-board' || current === previous ? 'stale' : 'fresh'
        }, { timeout: 2500 })
        .toBe('fresh')
      await expect(page.getByTestId('trump-choose')).toBeVisible({ timeout: 1000 })
      return true
    } catch {
      // Not this deal's hākem: start another one.
    }
  }
  return false
}

test('the finished trick holds for the 600 ms frame with the winner outlined, then clears', async ({ page }) => {
  await page.goto(EASY_MATCH)
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await startProbes(page)

  const winner = await playToFour(page)
  expect(winner, 'the winning slot carries the outline while held').not.toBeNull()
  // The fourth card arrives over 140 ms and starts 24 px above its slot, so any rect measured during
  // that window sees a card in flight, not the settled frame (it crossed the pill and failed this
  // probe). Wait for the arrival animation itself rather than guessing a delay.
  await page.evaluate(async () => {
    const cards = [...document.querySelectorAll('.trick-area__slot .card-frame')]
    await Promise.all(
      cards.flatMap((card) => card.getAnimations()).map((animation) => animation.finished.catch(() => undefined)),
    )
  })

  // The pill belongs above the cluster: intersecting a played card was the defect T11 moved it for.
  const pillClash = await page.evaluate(() => {
    const pill = document.querySelector('[data-testid="trump-pill"]')?.getBoundingClientRect()
    if (pill === undefined) return 'no pill'
    // The slot, not the card: the winner's ring draws 6 px outside it, so the pill must clear that.
    const cards = [...document.querySelectorAll('.trick-area__slot')]
    return cards.some((card) => {
      const rect = card.getBoundingClientRect()
      return !(
        pill.right < rect.left - 6 ||
        pill.left > rect.right + 6 ||
        pill.bottom < rect.top - 6 ||
        pill.top > rect.bottom + 6
      )
    })
  })
  expect(pillClash, 'the trump pill touches a played card').toBe(false)

  await grayscaleShot(page, 'e2e/__screenshots__/trick-winner-grayscale.png')
  await expect(page.getByTestId('trump-pill')).toBeVisible()

  await expect.poll(async () => heldMs(page), { timeout: 10_000 }).not.toBeNull()
  const hold = await heldMs(page)
  console.log(`trick hold: ${hold?.held} ms, next frame: ${hold?.after} cards`)
  // 140 ms of this is the fourth card arriving, so the floor is 700: AC-18's 600 ms legible frame
  // plus most of the arrival. Measured 739-767 ms.
  expect(hold?.held, 'the fourth card stays for the 600 ms hold plus its arrival').toBeGreaterThanOrEqual(700)
  expect(hold?.after, 'and the table has cleared as the hold ends').not.toBe(4)

  // AC-33, asserted rather than logged: no un-input layout shift while a trick is played.
  const cls = await page.evaluate(() => (window as unknown as WindowWithProbe).__shiftTotal)
  console.log(`CLS across one trick (think=0): ${cls}`)
  expect(cls, 'no layout shift across a trick (AC-33)').toBeLessThanOrEqual(0.01)

  // The hand's last trick is the one the summary could push: play the hand out and prove the
  // summary never shared the screen with the held cards.
  const done = await playUntil(page, 'hand_complete', 120_000)
  expect(done, 'the hand reaches its summary').toBe(true)
  await expect(page.getByTestId('hand-summary')).toBeVisible()
  const violations = await page.evaluate(() => (window as unknown as WindowWithProbe).__violations)
  expect(violations, 'the summary appeared while the last trick was still held').toBe(0)

  // The summary sits in the rail's own row, so its entry moves the hand up by its height. That is a
  // deliberate state change after the hand ends with no card on the table — accepted in the spec's
  // AC-33 note, not play. The ceiling only catches a collapse (a panel taking the whole board);
  // the number is 0.197 today.
  const afterSummary = await page.evaluate(() => (window as unknown as WindowWithProbe).__shiftTotal)
  console.log(`CLS through the summary (accepted): ${afterSummary}`)
  expect(afterSummary, 'the summary does not collapse the board').toBeLessThanOrEqual(0.25)
})

test('reduced motion clears the trick at once and the hand still completes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(EASY_MATCH)
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await startProbes(page)

  const done = await playUntil(page, 'hand_complete', 120_000)
  expect(done, 'a hand still completes with reduced motion (AC-36)').toBe(true)

  // Under reduced motion there is no held frame at all: the fourth card's view and the next trick
  // land in the same tick, so `heldMs` is null. Null is the pass, but only if the probe was watching
  // and the hand really played (otherwise "nothing observed" would pass as "no hold").
  const watched = await page.evaluate(() => (window as unknown as WindowWithProbe).__ticks.length)
  expect(watched, 'the probe watched the hand play').toBeGreaterThan(0)
  const hold = await heldMs(page)
  console.log(`four-card frames under reduced motion: ${hold === null ? 'none' : `${hold.held} ms`}`)
  expect(hold, 'reduced motion never holds a finished trick (AC-36)').toBeNull()
})

test('the trump sheet fits both languages and reads without colour', async ({ page }) => {
  await page.goto(EASY_MATCH)
  await expect(page.getByTestId('menu')).toBeVisible()

  for (const locale of ['en', 'fa'] as const) {
    if (locale === 'fa') {
      await page.evaluate(() => {
        window.location.hash = '#/menu'
      })
      await expect(page.getByTestId('menu')).toBeVisible()
      await page.getByRole('button', { name: 'فارسی' }).click()
    }
    expect(await reachTrumpSheet(page), `a hākem deal in ${locale}`).toBe(true)
    expect(await page.evaluate(() => document.documentElement.dir)).toBe(locale === 'fa' ? 'rtl' : 'ltr')

    const sheet = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-testid="trump-choose"] button')].map(
        (button) => {
          const rect = button.getBoundingClientRect()
          const label = button.querySelector('span')
          return {
            height: Math.round(rect.height),
            clipped: label === null ? true : label.scrollWidth > label.clientWidth + 1,
            glyph: button.querySelector('svg') !== null,
          }
        },
      ),
    )
    expect(sheet, `${locale}: four suit choices`).toHaveLength(4)
    for (const option of sheet) {
      expect(option.height, `${locale}: suit button height`).toBeGreaterThanOrEqual(44)
      expect(option.clipped, `${locale}: suit word is not clipped`).toBe(false)
      expect(option.glyph, `${locale}: suit glyph`).toBe(true)
    }
    // `html`/`#root` clip at the viewport, so scrollHeight cannot see an overflow: measure the sheet.
    const fit = await page.evaluate(() => {
      const sheet = document.querySelector('[data-testid="trump-choose"]')?.getBoundingClientRect()
      const table = document.querySelector('.table')?.getBoundingClientRect()
      if (sheet === undefined || table === undefined) return null
      return {
        insideViewport:
          sheet.left >= 0 &&
          sheet.top >= 0 &&
          sheet.right <= window.innerWidth + 0.5 &&
          sheet.bottom <= window.innerHeight + 0.5,
        insideTable: sheet.left >= table.left - 0.5 && sheet.right <= table.right + 0.5,
        bottom: Math.round(sheet.bottom),
        viewport: window.innerHeight,
      }
    })
    expect(fit, `${locale}: the trump sheet is on screen`).not.toBeNull()
    expect(fit?.insideViewport, `${locale}: the sheet fits the viewport`).toBe(true)
    expect(fit?.insideTable, `${locale}: the sheet fits the board`).toBe(true)
    console.log(`${locale} trump sheet bottom: ${fit?.bottom} of ${fit?.viewport} px`)
    console.log(
      `${locale} trump sheet heights: ${sheet.map((option) => option.height).join(', ')} px`,
    )
    await page.screenshot({ path: `e2e/__screenshots__/trump-sheet-${locale}.png` })
  }

  // The trump pill is glyph + word, so grayscale leaves it unambiguous (AC-37, AC-49).
  const chosen = (await page.locator('[data-testid="trump-choose"] button span').first().textContent()) ?? ''
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('[data-testid="trump-choose"] button')?.click()
  })
  await expect(page.getByTestId('trump-pill')).toBeVisible()
  await expect(page.getByTestId('trump-pill').locator('svg')).toHaveCount(1)
  await expect(page.getByTestId('trump-pill')).toContainText(chosen)
  await grayscaleShot(page, 'e2e/__screenshots__/trump-pill-grayscale.png')
})

test('the live region announces trump, the turn and a trick winner (AC-48)', async ({ page }) => {
  await page.goto(EASY_MATCH)
  // Wait for a deal where the human calls trump, so the announcement happens after the recorder
  // is installed: a bot's call lands in the first milliseconds of an unattended deal.
  expect(await reachTrumpSheet(page), 'a hākem deal').toBe(true)
  await recordAnnouncements(page)
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('[data-testid="trump-choose"] button')?.click()
  })

  const done = await playUntil(page, 'hand_complete', 120_000)
  expect(done, 'a hand reaches its summary').toBe(true)

  const said = await page.evaluate(() => (window as unknown as WindowWithProbe).__said)
  console.log(`announcements: ${JSON.stringify(said)}`)
  expect(
    said.some((sentence) => sentence.startsWith('Trump is ')),
    'the trump call is announced',
  ).toBe(true)
  expect(
    said.some((sentence) => sentence.includes('won the trick')),
    'the trick winner is announced',
  ).toBe(true)
  expect(
    said.some((sentence) => sentence === 'Your turn.'),
    'the player is told when it is their turn',
  ).toBe(true)
})

test('a bot move respects the engine think time (AC-30)', async ({ page }) => {
  // Default think time: this is exactly the path ?think=0 skips, so it must still be honoured.
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()

  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    // Wait until the player's move cannot be the fourth card: after a non-final card the next seat
    // is always a bot, so the next view is that bot's and the gap is one think_ms plus a round trip.
    // (After a fourth card the 600 ms hold would sit in the gap.) Leading (0 cards) counts too.
    const ready = await page.evaluate(
      () =>
        document.querySelectorAll('[data-testid="card-button"][data-legal="true"]').length > 0 &&
        document.querySelectorAll('.trick-area__slot .card-frame').length <= 2,
    )
    if (ready) break
    await playOneMove(page)
    await page.waitForTimeout(30)
  }

  const before = Number(await page.getByTestId('table').getAttribute('data-seq'))
  await page.evaluate(() => {
    ;[...document.querySelectorAll<HTMLButtonElement>('[data-testid="card-button"][data-legal="true"]')]
      .at(-1)
      ?.click()
  })
  const seq = async (): Promise<number> =>
    Number(await page.getByTestId('table').getAttribute('data-seq'))
  // The player's own card lands first (that view is not paced); the next advance is the bot's,
  // and the time between the two is one engine `think_ms` plus one round trip (AC-30).
  await expect.poll(seq, { timeout: 10_000, intervals: [25] }).toBeGreaterThan(before)
  const ownView = Date.now()
  await expect.poll(seq, { timeout: 10_000, intervals: [25] }).toBeGreaterThan(before + 1)
  const gap = Date.now() - ownView
  console.log(`bot think time before its move: ${gap} ms`)
  // Two transitions, each observed up to 25 ms late, so this proves "it waited", not "exactly 350".
  expect(gap, 'the bot waits at least its floor think time').toBeGreaterThanOrEqual(300)
  expect(gap, 'and no longer than the ceiling plus a round trip').toBeLessThanOrEqual(2200)
})

/**
 * What AC-50 must survive a language switch unchanged: the hand (rank + suit of each card, both
 * locale-free on the painted face), the score (Persian digits folded back to Latin), the seat on
 * turn and the engine's view sequence.
 */
async function boardPrint(page: Page): Promise<{ hand: string[]; score: string; turn: string | null; seq: number }> {
  return page.evaluate(() => ({
    hand: [...document.querySelectorAll('[data-testid="card-button"]')].map(
      (card) =>
        `${card.querySelector('.card-face__rank')?.textContent ?? ''}${card.querySelector('.card-face')?.getAttribute('data-suit') ?? ''}`,
    ),
    score: (document.querySelector('[data-testid="scoreboard"]')?.textContent ?? '').replace(
      /[۰-۹]/g,
      (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)),
    ),
    turn: document.querySelector('[data-active="true"]')?.getAttribute('data-testid') ?? null,
    seq: Number(document.querySelector('[data-testid="table"]')?.getAttribute('data-seq')),
  }))
}

test('the pause sheet switches language mid-match and Resume keeps the same match (AC-50)', async ({ page }) => {
  await page.goto(EASY_MATCH)
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()

  // Pause on our own turn with a dealt hand (the human always sits south): nothing is queued in the
  // engine, so the board is static while the sheet is up and any difference after Resume is the
  // sheet's doing.
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline && !(await ourTurnWithCards(page))) {
    await playOneMove(page)
    await page.waitForTimeout(15)
  }
  expect(await ourTurnWithCards(page), 'our turn with cards on the rail').toBe(true)

  await page.getByTestId('pause').click()
  const sheet = page.getByTestId('pause-sheet')
  await expect(sheet).toBeVisible()
  const before = await boardPrint(page)
  expect(before.hand.length, 'a dealt hand is on the rail').toBeGreaterThan(0)

  // The same control as the menu: a labelled group of both endonyms, the active one pressed.
  const lang = sheet.locator('.lang')
  await expect(sheet.getByRole('group', { name: 'Language' })).toBeVisible()
  await expect(lang.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
  await expect(lang.getByRole('button', { name: 'فارسی' })).toHaveAttribute('aria-pressed', 'false')

  // AC-45: the row is still 44 px tall and the sheet still fits a 360x640 phone without a scroll.
  const fit = await page.evaluate(() => {
    const rect = document.querySelector('[data-testid="pause-sheet"]')?.getBoundingClientRect()
    const heights = [...document.querySelectorAll('.lang__option')].map((option) =>
      Math.round(option.getBoundingClientRect().height),
    )
    if (rect === undefined) return null
    return {
      inside:
        rect.left >= 0 &&
        rect.top >= 0 &&
        rect.right <= window.innerWidth + 0.5 &&
        rect.bottom <= window.innerHeight + 0.5,
      heights,
    }
  })
  expect(fit, 'the sheet is on screen').not.toBeNull()
  expect(fit?.inside, 'the pause sheet fits the viewport').toBe(true)
  for (const height of fit?.heights ?? []) expect(height, 'language tap target').toBeGreaterThanOrEqual(44)
  await page.screenshot({ path: 'e2e/__screenshots__/pause-language-en.png' })

  await lang.getByRole('button', { name: 'فارسی' }).click()

  // Strings and direction change in place; the board under the sheet is untouched.
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(sheet).toContainText('مکث')
  await expect(lang.getByRole('button', { name: 'فارسی' })).toHaveAttribute('aria-pressed', 'true')
  await expect(lang.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false')
  expect(await boardPrint(page), 'a language switch leaves the match untouched').toEqual(before)
  await page.screenshot({ path: 'e2e/__screenshots__/pause-language-fa.png' })

  // Resume is the same match, not a new deal: same hand, scores, turn — and now in Persian.
  await sheet.getByRole('button', { name: 'ادامه' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByTestId('table-header')).toContainText('دور')
  expect(await boardPrint(page), 'Resume returns to the identical match state').toEqual(before)
})

test('the pause sheet is a real modal: focus enters, Tab stays inside, Escape resumes (AC-51)', async ({
  page,
}) => {
  await page.goto(EASY_MATCH)
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()

  const table = page.getByTestId('table')
  const pause = page.getByTestId('pause')
  const sheet = page.getByTestId('pause-sheet')

  // Opened from the keyboard, the way a keyboard-only player reaches it.
  await pause.focus()
  await page.keyboard.press('Enter')
  await expect(sheet).toBeVisible()

  // Focus lands on the sheet's first action, and the board behind it is out of reach.
  await expect(sheet.getByRole('button', { name: 'Resume' })).toBeFocused()
  expect(
    await page.evaluate(() => document.querySelector('[data-testid="table"]')?.hasAttribute('inert')),
    'the board is inert while the dialog is up',
  ).toBe(true)

  const inSheet = (): Promise<boolean> =>
    page.evaluate(() => document.activeElement?.closest('[data-testid="pause-sheet"]') !== null)
  const seq = await table.getAttribute('data-seq')
  for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key)
    expect(await inSheet(), `focus stays in the sheet after ${key}`).toBe(true)
  }

  // While the sheet is up nothing reaches the engine: the board still shows the view it paused on.
  // (The check belongs here, before Escape: Escape is Resume, and a bot that was mid-turn when the
  // pause landed plays on as soon as the board comes back.)
  expect(await table.getAttribute('data-seq'), 'no engine action while paused').toBe(seq)

  // Escape is Resume: the dialog closes and focus goes back to what opened it.
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(pause).toBeFocused()
})

test('a paused match does not tick: no bot move until Resume (AC-52)', async ({ page }) => {
  // Real think timings: the pause has to land while a bot is thinking, and the proof is that the
  // engine state stands still for longer than the bot's own delay.
  await page.goto('/#/menu')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByTestId('table')).toBeVisible()

  const table = page.getByTestId('table')
  const sheet = page.getByTestId('pause-sheet')
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline && !(await ourTurnWithCards(page))) {
    await playOneMove(page)
    await page.waitForTimeout(15)
  }
  expect(await ourTurnWithCards(page), 'our turn with cards on the rail').toBe(true)

  // The table holds exactly four cards only while a finished trick is being held (AC-16), and a
  // held trick gates the bots on its own: pausing there would prove nothing about AC-52.
  const trickSize = (): Promise<number> =>
    page.evaluate(
      () => document.querySelectorAll('[data-testid="trick-area"] .trick-area__slot .card-face').length,
    )

  // Play a card, wait for the engine's answer, then pause the moment a bot holds the turn — retried
  // because the bot may already have answered inside the think window.
  let pausedOnBotTurn = false
  for (let attempt = 0; attempt < 6 && !pausedOnBotTurn; attempt++) {
    const before = await table.getAttribute('data-seq')
    await playOneMove(page)
    await expect.poll(async () => table.getAttribute('data-seq'), { timeout: 5000 }).not.toBe(before)
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('[data-testid="pause"]')?.click())
    pausedOnBotTurn = (await botTurn(page)) && (await trickSize()) <= 3
    if (!pausedOnBotTurn) {
      await sheet.getByRole('button', { name: 'Resume' }).click()
      await expect(sheet).toBeHidden()
      await expect.poll(() => botTurn(page), { timeout: 5000 }).toBe(false)
    }
  }
  expect(pausedOnBotTurn, 'paused on a bot turn with no trick held').toBe(true)

  const frozen = await table.getAttribute('data-seq')
  const rail = await page.locator('[data-testid="card-button"]').count()
  await page.waitForTimeout(3000)
  expect(await table.getAttribute('data-seq'), 'the engine state stands still while paused').toBe(frozen)
  expect(await page.locator('[data-testid="card-button"]').count(), 'the rail did not change').toBe(rail)
  expect(await botTurn(page), 'the queued bot move did not land').toBe(true)

  // Resume: the frozen move goes through.
  await sheet.getByRole('button', { name: 'Resume' }).click()
  await expect
    .poll(async () => Number(await table.getAttribute('data-seq')), { timeout: 8000 })
    .toBeGreaterThan(Number(frozen))
})
