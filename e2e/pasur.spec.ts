import { expect, type Page, test } from '@playwright/test'

// Pasur owns `/__engine5` so this file's matches never reset the serial specs' matches (plan D6).
// Start requests are seeded so the multi-option picker, sur and no-sur cases are deterministic:
// seed 20 reaches all of them and ends the match after three deals.
type WithPasur = Page & {
  __pasur?: RouteLog
}

interface RouteLog {
  seed: number | null
  bodies: unknown[]
}

interface WireCard {
  rank: string
  suit: string
}

interface WireLegalMove {
  card: WireCard
  take: WireCard[]
}

interface WireLastAction {
  seat: number
  card: WireCard
  take: WireCard[]
  sur: boolean
  no_sur: 'jack' | 'last' | null
  sweep: WireCard[]
  sweeper: number | null
  dealt: boolean
}

interface WireDealScore {
  clubs: number
  club_points: number
  aces: number
  jacks: number
  two_club_points: number
  ten_diamond_points: number
  surs: number
  sur_points: number
  total: number
  cards: number
}

interface WireDealSummary {
  hand_no: number
  scores: [WireDealScore, WireDealScore]
  totals: [number, number]
  next_first: number
}

interface WireState {
  phase: 'playing' | 'deal_complete' | 'match_complete'
  target: number
  hand_no: number
  current: number
  table: WireCard[]
  deck_count: number
  hand_counts: [number, number]
  pile_counts: [number, number]
  surs: [number, number]
  scores: [number, number]
  your_hand: WireCard[]
  legal: WireLegalMove[]
  last_action: WireLastAction | null
  last_deal: WireDealSummary | null
  winner: number | null
}

interface WireView {
  seq: number
  state: WireState
}

interface SentAct {
  game?: string
  action?: { type?: string; card?: WireCard; take?: WireCard[] }
}

const round = (page: Page): RouteLog => {
  const log = (page as WithPasur).__pasur
  if (log === undefined) throw new Error('the Pasur route log is missing')
  return log
}

test.beforeEach(async ({ page }) => {
  const log: RouteLog = { seed: 20, bodies: [] }
  ;(page as WithPasur).__pasur = log
  await page.route('**/__engine', (route) => {
    const request = route.request()
    const url = request.url().replace('/__engine', '/__engine5')
    const original = request.postData()
    if (original !== null) {
      const parsed = JSON.parse(original) as { type?: string; seed?: number | null }
      log.bodies.push(parsed)
      if (parsed.type === 'start_match' && log.seed !== null) {
        parsed.seed = log.seed
        return route.continue({ url, postData: JSON.stringify(parsed) })
      }
    }
    return route.continue({ url })
  })
})

// ?think=0 skips the bot presentation delay, as in the other specs.
const MENU = '/?think=0#/menu'
const TAP_MIN = 44
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹'

const persian = (value: number): string =>
  String(value).replace(/[0-9]/g, (digit) => PERSIAN[Number(digit)] ?? digit)

const RANK_WORDS: Record<string, string> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack' }
const SUIT_WORDS: Record<string, string> = {
  hearts: 'Hearts',
  diamonds: 'Diamonds',
  spades: 'Spades',
  clubs: 'Clubs',
}
const cardLabel = (card: WireCard): string =>
  `${RANK_WORDS[card.rank] ?? card.rank} of ${SUIT_WORDS[card.suit] ?? card.suit}`

const suitOrder = (suit: string): number => ['hearts', 'diamonds', 'spades', 'clubs'].indexOf(suit)
const rankOrder = (rank: string): number =>
  ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'].indexOf(rank)
const sortedHand = (hand: readonly WireCard[]): WireCard[] =>
  [...hand].sort(
    (a, b) => suitOrder(a.suit) - suitOrder(b.suit) || rankOrder(a.rank) - rankOrder(b.rank),
  )
const sortedIndex = (hand: readonly WireCard[], card: WireCard): number =>
  sortedHand(hand).findIndex((held) => held.rank === card.rank && held.suit === card.suit)

const playButton = (page: Page) => page.getByRole('button', { name: 'Play', exact: true })
const pasurOption = (page: Page) => page.getByRole('button', { name: 'Pasur', exact: true })
const cards = (page: Page) => page.getByTestId('hand-rail').locator('.card-button')

interface FitMetrics {
  viewportHeight: number
  viewportWidth: number
  pasurTop: number
  pasurBottom: number
  middleScrollHeight: number
  middleClientHeight: number
  next: { top: number; bottom: number; left: number; right: number } | null
  scrollWidth: number
  clientWidth: number
}

async function fitMetrics(page: Page): Promise<FitMetrics> {
  return page.evaluate(() => {
    const box = (selector: string): DOMRect => {
      const element = document.querySelector<HTMLElement>(selector)
      if (element === null) throw new Error(`missing ${selector}`)
      return element.getBoundingClientRect()
    }
    const pasur = box('[data-testid="table"]')
    const middleElement = document.querySelector<HTMLElement>('.pasur__middle')
    if (middleElement === null) throw new Error('missing .pasur__middle')
    const nextElement = document.querySelector<HTMLElement>('[data-testid="begin-next-deal"]')
    const next = nextElement === null ? null : nextElement.getBoundingClientRect()
    return {
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
      pasurTop: pasur.top,
      pasurBottom: pasur.bottom,
      middleScrollHeight: middleElement.scrollHeight,
      middleClientHeight: middleElement.clientHeight,
      next:
        next === null
          ? null
          : { top: next.top, bottom: next.bottom, left: next.left, right: next.right },
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }
  })
}

async function expectBoardFits(page: Page, label: string): Promise<FitMetrics> {
  const metrics = await fitMetrics(page)
  expect(metrics.pasurTop, `${label}: .pasur top inside the viewport`).toBeGreaterThanOrEqual(-0.5)
  expect(metrics.pasurBottom, `${label}: .pasur bottom inside the viewport`).toBeLessThanOrEqual(
    metrics.viewportHeight + 0.5,
  )
  expect(
    metrics.middleScrollHeight,
    `${label}: .pasur__middle has no hidden overflow`,
  ).toBeLessThanOrEqual(metrics.middleClientHeight + 1)
  expect(metrics.scrollWidth, `${label}: no horizontal document overflow`).toBeLessThanOrEqual(
    metrics.clientWidth,
  )
  console.log(`${label} fit: ${JSON.stringify(metrics)}`)
  return metrics
}

async function expectSummaryFits(page: Page, label: string): Promise<void> {
  const metrics = await expectBoardFits(page, label)
  expect(metrics.next, `${label}: Next deal button exists`).not.toBeNull()
  if (metrics.next === null) return
  expect(metrics.next.top, `${label}: Next deal top inside the viewport`).toBeGreaterThanOrEqual(0)
  expect(metrics.next.bottom, `${label}: Next deal bottom inside the viewport`).toBeLessThanOrEqual(
    metrics.viewportHeight,
  )
  expect(metrics.next.left, `${label}: Next deal left inside the viewport`).toBeGreaterThanOrEqual(0)
  expect(metrics.next.right, `${label}: Next deal right inside the viewport`).toBeLessThanOrEqual(
    metrics.viewportWidth,
  )
}

/** The engine's own view of the Pasur match, read through the same bridge the app posts to. */
async function engine(page: Page): Promise<WireView> {
  return page.evaluate(async () => {
    const response = await fetch('/__engine', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'view' }),
    })
    const body = (await response.json()) as {
      view: { seq: number; state: WireState }
    }
    return body.view
  })
}

const tableSeq = (page: Page): Promise<number> =>
  page.evaluate(() =>
    Number(document.querySelector('[data-testid="table"]')?.getAttribute('data-seq') ?? -1),
  )

async function startPasur(page: Page, locale: 'en' | 'fa' = 'en'): Promise<void> {
  await page.goto(MENU)
  if (locale === 'fa') {
    await page.getByRole('button', { name: 'فارسی' }).click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  }
  const game = page.getByRole('button', { name: locale === 'fa' ? 'پاسور' : 'Pasur', exact: true })
  await game.click()
  await expect(game).toHaveAttribute('aria-pressed', 'true')
  const next = page.locator('.menu__secondary')
  if ((await next.count()) > 0) await next.click()
  else await page.getByRole('button', { name: locale === 'fa' ? 'بازی' : 'Play', exact: true }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-game', 'pasur')
}

const sentActions = (log: RouteLog): SentAct[] =>
  log.bodies.flatMap((body) => {
    const record = body as { type?: unknown; action?: unknown } | null
    if (record === null || record.type !== 'act') return []
    return [record.action as SentAct]
  })

async function waitForSeqChange(page: Page, before: number): Promise<void> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if ((await engine(page)).seq !== before) return
    await page.waitForTimeout(10)
  }
  throw new Error(`Pasur seq stayed at ${before}`)
}

async function waitForMoveOrPicker(page: Page, before: number): Promise<'moved' | 'picker'> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if ((await page.getByTestId('capture-picker').count()) > 0) return 'picker'
    if ((await tableSeq(page)) !== before) return 'moved'
    await page.waitForTimeout(10)
  }
  throw new Error(`no move or picker after seq ${before}`)
}

async function clickFirstLegalDom(page: Page): Promise<void> {
  await page.evaluate(() => {
    const card = document.querySelector<HTMLButtonElement>(
      '[data-testid="hand-rail"] .card-button[data-legal="true"]',
    )
    if (card === null) throw new Error('no legal Pasur card in the hand rail')
    card.click()
  })
}

function multiOption(
  state: WireState,
): { card: WireCard; options: WireLegalMove[] } | null {
  const groups = new Map<string, WireLegalMove[]>()
  for (const move of state.legal) {
    const key = `${move.card.rank}|${move.card.suit}`
    const list = groups.get(key)
    if (list === undefined) groups.set(key, [move])
    else list.push(move)
  }
  for (const moves of groups.values()) {
    const first = moves[0]
    if (moves.length > 1 && first !== undefined) return { card: first.card, options: moves }
  }
  return null
}

interface WalkOptions {
  stop?: (view: WireView) => boolean
  observe?: (view: WireView) => Promise<void>
  onPicker?: () => void
  budget?: number
}

/** Plays the match through the DOM, resolving pickers and summaries on the way to `stop`. */
async function walk(page: Page, options: WalkOptions = {}): Promise<WireView> {
  const deadline = Date.now() + (options.budget ?? 180_000)
  let observed = -1
  while (Date.now() < deadline) {
    const view = await engine(page)
    // Bot turns move between polls and have no resting DOM frame to inspect; a human turn, a deal
    // end and the end screen do, so observations wait for the board to hold that exact state.
    const stable =
      view.state.phase === 'match_complete' ||
      view.state.phase === 'deal_complete' ||
      (view.state.phase === 'playing' && view.state.current === 0)
    if (!stable) {
      await page.waitForTimeout(10)
      continue
    }
    if (view.seq !== observed) {
      if (view.state.phase !== 'match_complete') {
        await expect(page.getByTestId('table')).toHaveAttribute('data-seq', String(view.seq), {
          timeout: 10_000,
        })
      }
      if (options.observe !== undefined) await options.observe(view)
      observed = view.seq
    }
    if (options.stop?.(view) === true) return view
    if (view.state.phase === 'match_complete') return view
    if (view.state.phase === 'deal_complete') {
      await page.getByTestId('begin-next-deal').click()
      await waitForSeqChange(page, view.seq)
      continue
    }
    if ((await page.getByTestId('capture-picker').count()) > 0) {
      expect(await page.getByTestId('capture-option').count()).toBeGreaterThan(1)
      options.onPicker?.()
      await page.getByTestId('capture-option').first().click()
      await waitForSeqChange(page, view.seq)
      continue
    }
    await clickFirstLegalDom(page)
    await waitForMoveOrPicker(page, view.seq)
  }
  throw new Error('Pasur walk exceeded its budget')
}

interface MultiTarget {
  seq: number
  state: WireState
  card: WireCard
  options: WireLegalMove[]
}

async function reachMultiOption(page: Page, budget = 120_000): Promise<MultiTarget> {
  const deadline = Date.now() + budget
  while (Date.now() < deadline) {
    const view = await engine(page)
    if (view.state.phase !== 'playing') throw new Error('deal ended before a multi-option capture')
    if (view.state.current === 0) {
      await expect(page.getByTestId('table')).toHaveAttribute('data-seq', String(view.seq), {
        timeout: 10_000,
      })
      const multi = multiOption(view.state)
      if (multi !== null) {
        return { seq: view.seq, state: view.state, card: multi.card, options: multi.options }
      }
      await clickFirstLegalDom(page)
      await waitForMoveOrPicker(page, view.seq)
      continue
    }
    await page.waitForTimeout(10)
  }
  throw new Error('no multi-option capture within budget')
}

test('a whole match by mouse reaches 62: picker, sur and no-sur notices, summary and replay', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await startPasur(page)

  const opened = await engine(page)
  expect(opened.state.phase).toBe('playing')
  expect(opened.state.hand_no).toBe(1)
  expect(opened.state.current).toBe(0)
  expect(opened.state.target).toBe(62)
  expect(opened.state.scores).toEqual([0, 0])
  await expect(page.getByTestId('table-header')).toContainText('62')
  await expect(page.getByTestId('pasur-deck')).toContainText('40')
  await expect(page.getByTestId('pasur-pile-0')).toHaveText('0')
  await expect(page.getByTestId('pasur-pile-1')).toHaveText('0')
  await expect(page.getByTestId('pasur-score-0')).toHaveText('0')
  await expect(page.getByTestId('pasur-score-1')).toHaveText('0')
  await expect(page.getByTestId('table-cards').locator('.card-frame')).toHaveCount(4)
  await expect(cards(page)).toHaveCount(4)
  // The opponent has a count and no card face: the board never shows another hand.
  await expect(page.getByTestId('pasur-opponent')).toContainText('4')
  await expect(page.getByTestId('pasur-opponent').locator('.card-face')).toHaveCount(0)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    'no sideways scroll at 360 px',
  ).toBeLessThanOrEqual(1)
  for (const control of [page.getByTestId('pause'), cards(page).first()]) {
    const box = await control.boundingBox()
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(TAP_MIN)
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(TAP_MIN)
  }

  // First move by pointer; the rest of the serial walk is dispatched on the DOM.
  await page.locator('[data-testid="hand-rail"] .card-button[data-legal="true"]').first().click()
  if ((await waitForMoveOrPicker(page, opened.seq)) === 'picker') {
    await page.getByTestId('capture-option').first().click()
    await waitForSeqChange(page, opened.seq)
  }

  const seen = { pickers: 0, sur: false, jack: false, last: false, deals: 0 }
  const observed = new Set<number>()
  const end = await walk(page, {
    stop: (view) => view.state.phase === 'match_complete',
    onPicker: () => {
      seen.pickers += 1
    },
    observe: async ({ seq, state }) => {
      if (observed.has(seq)) return
      observed.add(seq)
      const action = state.last_action
      if (state.phase !== 'match_complete' && action !== null) {
        if (action.sur) {
          seen.sur = true
          const notices = page.getByTestId('pasur-notices')
          await expect(notices).toBeVisible()
          await expect(notices).toContainText('cleared the table with')
          await expect(notices).toContainText('— sur.')
          await expect(page.getByTestId(`pasur-surs-${action.seat}`)).toHaveText(
            String(state.surs[action.seat] ?? 0),
          )
        }
        if (action.no_sur === 'jack') {
          seen.jack = true
          await expect(page.getByTestId('pasur-notices')).toContainText(
            'No sur: a jack cleared the table.',
          )
        }
        if (action.no_sur === 'last') {
          seen.last = true
          await expect(page.getByTestId('pasur-notices')).toContainText(
            'No sur: the deck is empty',
          )
        }
      }
      if (state.phase === 'deal_complete') {
        seen.deals += 1
        const deal = state.last_deal
        expect(deal, 'a completed deal carries its summary').not.toBeNull()
        if (deal === null) return
        expect(deal.hand_no).toBe(state.hand_no)
        expect(deal.totals).toEqual(state.scores)
        const dealSum = (deal.scores[0]?.total ?? 0) + (deal.scores[1]?.total ?? 0)
        const surs = (state.surs[0] ?? 0) + (state.surs[1] ?? 0)
        expect(dealSum, 'a deal pays 20 points plus 5 per sur').toBe(20 + 5 * surs)
        await expect(page.getByTestId('hand-summary')).toBeVisible()
        for (const seat of [0, 1] as const) {
          const score = deal.scores[seat]
          const values = page.getByTestId(`deal-score-${seat}`).locator('.hand-summary__value')
          await expect(values.nth(0)).toHaveText(String(score.total))
          await expect(values.nth(1)).toHaveText(String(deal.totals[seat] ?? 0))
        }
        await expectSummaryFits(page, 'en')
      }
    },
  })

  expect(end.state.phase).toBe('match_complete')
  expect(end.state.winner).toBe(1)
  expect(end.state.scores).toEqual([7, 73])
  expect(seen).toEqual({ pickers: 2, sur: true, jack: true, last: true, deals: 2 })

  await expect(page.getByTestId('match-end')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('match-end')).toContainText('Match over')
  await expect(page.getByTestId('match-end')).toContainText('The opponent won the match')
  expect(await page.getByTestId('pasur-totals').locator('dd').allTextContents()).toEqual(['7', '73'])
  await expect(page.getByTestId('play-again')).toBeVisible()
  const lastDeal = end.state.last_deal
  expect(lastDeal).not.toBeNull()
  if (lastDeal !== null) {
    await expect(
      page.getByTestId('match-end').getByTestId('deal-score-0').locator('.hand-summary__value').nth(0),
    ).toHaveText(String(lastDeal.scores[0].total))
    await expect(
      page.getByTestId('match-end').getByTestId('deal-score-1').locator('.hand-summary__value').nth(1),
    ).toHaveText('73')
  }

  await page.getByTestId('play-again').click()
  await expect(page.getByTestId('table')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('table')).toHaveAttribute('data-game', 'pasur')
  const restarted = await engine(page)
  expect(restarted.state.phase).toBe('playing')
  expect(restarted.state.hand_no).toBe(1)
  expect(restarted.state.scores).toEqual([0, 0])
  expect(restarted.state.current).toBe(0)
  await expect(cards(page)).toHaveCount(4)
})

test('a card with several subsets opens the picker: cancel keeps the turn, the chosen subset is sent', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await startPasur(page)

  const target = await reachMultiOption(page)
  expect(target.options.length).toBeGreaterThan(1)
  const index = sortedIndex(target.state.your_hand, target.card)
  expect(index).toBeGreaterThanOrEqual(0)
  const handCard = cards(page).nth(index)
  await expect(handCard).toHaveAttribute('data-legal', 'true')
  await handCard.click()
  await expect(page.getByTestId('capture-picker')).toBeVisible()
  await expectBoardFits(page, 'en picker')

  // Nothing is played until a subset is chosen.
  expect((await engine(page)).seq).toBe(target.seq)
  await expect(page.getByTestId('capture-picker')).toContainText(
    `Choose what ${cardLabel(target.card)} takes`,
  )
  const options = page.getByTestId('capture-option')
  await expect(options).toHaveCount(target.options.length)
  for (let optionIndex = 0; optionIndex < target.options.length; optionIndex += 1) {
    const option = target.options[optionIndex]
    if (option === undefined) continue
    await expect(options.nth(optionIndex)).toHaveAttribute(
      'aria-label',
      option.take.map(cardLabel).join(', '),
    )
  }
  await expect(options.first()).toBeFocused()
  const boxes = await page
    .getByTestId('capture-picker')
    .locator('button')
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect()
        return { width: rect.width, height: rect.height }
      }),
    )
  expect(boxes.length).toBe(target.options.length + 1)
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(TAP_MIN)
    expect(box.height).toBeGreaterThanOrEqual(TAP_MIN)
  }

  await page.getByTestId('capture-cancel').click()
  await expect(page.getByTestId('capture-picker')).toHaveCount(0)
  expect((await engine(page)).seq).toBe(target.seq)
  expect(
    await page.evaluate(
      () =>
        document.activeElement?.matches(
          '[data-testid="hand-rail"] .card-button[data-legal="true"]',
        ) ?? false,
    ),
    'cancel returns focus to a legal hand card',
  ).toBe(true)
  expect(
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null),
    'cancel returns focus to the card that opened the picker',
  ).toBe(cardLabel(target.card))

  await handCard.click()
  await expect(page.getByTestId('capture-picker')).toBeVisible()
  const chosenIndex = target.options.length - 1
  const chosen = target.options[chosenIndex]
  expect(chosen).toBeDefined()
  if (chosen === undefined) return
  const beforePiles = target.state.pile_counts[0] ?? 0
  await options.nth(chosenIndex).click()
  await waitForSeqChange(page, target.seq)

  let sent: SentAct | undefined
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline && sent === undefined) {
    sent = sentActions(round(page)).find(
      (entry) =>
        entry.game === 'pasur' &&
        entry.action?.type === 'play_card' &&
        entry.action.card?.rank === target.card.rank &&
        entry.action.card?.suit === target.card.suit &&
        JSON.stringify(entry.action.take) === JSON.stringify(chosen.take),
    )
    if (sent === undefined) await page.waitForTimeout(10)
  }
  expect(sent, 'the picker sent the chosen subset with the card').toBeDefined()
  await expect
    .poll(async () => (await engine(page)).state.pile_counts[0], { timeout: 10_000 })
    .toBe(beforePiles + 1 + chosen.take.length)
  expect(
    (await engine(page)).state.your_hand.some(
      (held) => held.rank === target.card.rank && held.suit === target.card.suit,
    ),
    'the played card left the hand',
  ).toBe(false)
})

test('fa: Persian digits, RTL layout and Latin card ranks', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await startPasur(page, 'fa')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')

  const opened = await engine(page)
  expect(opened.state.hand_no).toBe(1)
  await expect(page.getByTestId('table-header')).toContainText('۶۲')
  expect(await page.getByTestId('table-header').innerText()).not.toMatch(/[0-9]/)
  await expect(page.getByTestId('pasur-deck')).toContainText('۴۰')
  expect(await page.getByTestId('pasur-deck').innerText()).not.toMatch(/[0-9]/)
  for (const id of [
    'pasur-pile-0',
    'pasur-pile-1',
    'pasur-surs-0',
    'pasur-surs-1',
    'pasur-score-0',
    'pasur-score-1',
  ]) {
    await expect(page.getByTestId(id)).toHaveText('۰')
  }
  expect(await page.getByTestId('pasur-self').innerText()).toContain('۴')

  const ranks = await page.locator('.card-face__rank').allTextContents()
  expect(ranks.length).toBeGreaterThanOrEqual(8)
  for (const rank of ranks) expect(rank, 'a Latin card rank').toMatch(/^(10|[2-9JQKA])$/)
  const names = await cards(page).evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('aria-label') ?? ''),
  )
  expect(names).toHaveLength(4)
  for (const name of names) expect(name, 'a Persian card name').not.toContain(' of ')

  const bidi = await page
    .getByTestId('pasur-deck')
    .locator('b')
    .evaluate((element) => ({
      direction: getComputedStyle(element).direction,
      dir: element.getAttribute('dir'),
    }))
  expect(bidi, 'the number is an LTR island in the Persian page').toEqual({
    direction: 'ltr',
    dir: 'ltr',
  })

  const target = await reachMultiOption(page)
  const index = sortedIndex(target.state.your_hand, target.card)
  const handCard = cards(page).nth(index)
  await handCard.click()
  await expect(page.getByTestId('capture-picker')).toBeVisible()
  await expect(page.getByTestId('capture-picker')).toContainText('انتخاب کنید')
  await expectBoardFits(page, 'fa picker')
  const optionLabels = await page.getByTestId('capture-option').evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('aria-label') ?? ''),
  )
  expect(optionLabels).toHaveLength(target.options.length)
  for (const label of optionLabels) expect(label).not.toContain(' of ')
  const chosen = target.options[0]
  const beforePiles = target.state.pile_counts[0] ?? 0
  await page.getByTestId('capture-option').first().click()
  await waitForSeqChange(page, target.seq)
  const expected = persian(beforePiles + 1 + (chosen?.take.length ?? 0))
  await expect(page.getByTestId('pasur-pile-0')).toHaveText(expected)
  expect(await page.getByTestId('pasur-pile-0').innerText()).not.toMatch(/[0-9]/)

  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    'no sideways scroll in fa',
  ).toBeLessThanOrEqual(1)
  await page.screenshot({ path: 'e2e/__screenshots__/pasur-fa-360x640.png' })

  const dealEnd = await walk(page, {
    stop: (view) => view.state.phase === 'deal_complete',
    budget: 90_000,
  })
  expect(dealEnd.state.phase).toBe('deal_complete')
  await expect(page.getByTestId('hand-summary')).toBeVisible()
  await expectSummaryFits(page, 'fa')
})

const focusedText = (page: Page): Promise<string> =>
  page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')

async function tabTo(page: Page, selector: string, presses = 20): Promise<boolean> {
  const on = async (): Promise<boolean> =>
    page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)
  if (await on()) return true
  for (let press = 0; press < presses; press += 1) {
    await page.keyboard.press('Tab')
    if (await on()) return true
  }
  return false
}

const domState = (page: Page): Promise<{ end: boolean; summary: boolean; picker: boolean; legal: boolean }> =>
  page.evaluate(() => ({
    end: document.querySelector('[data-testid="match-end"]') !== null,
    summary: document.querySelector('[data-testid="hand-summary"]') !== null,
    picker: document.querySelector('[data-testid="capture-picker"]') !== null,
    legal:
      document.querySelector('[data-testid="hand-rail"] .card-button[data-legal="true"]') !== null,
  }))

async function waitForDomOutcome(page: Page, before: number): Promise<void> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => ({
      picker: document.querySelector('[data-testid="capture-picker"]') !== null,
      seq: Number(document.querySelector('[data-testid="table"]')?.getAttribute('data-seq') ?? -1),
    }))
    if (state.picker || state.seq !== before) return
    await page.waitForTimeout(10)
  }
  throw new Error(`keyboard action had no outcome after seq ${before}`)
}

test('a Pasur match is playable on the keyboard alone, picker included (AC-40)', async ({
  page,
}) => {
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 360, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(MENU)
  await expect(page.getByTestId('menu')).toBeVisible()
  await page.evaluate(() => {
    const store = window as Window & { __pointer?: number }
    store.__pointer = 0
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
      window.addEventListener(type, () => (store.__pointer = (store.__pointer ?? 0) + 1), true)
    }
  })

  // The menu: Play is first; Pasur is the fourth game picker button, three Tabs below it.
  await page.keyboard.press('Tab')
  await expect(playButton(page)).toBeFocused()
  expect(await tabTo(page, '[aria-label="Game"] button:nth-child(4)', 6)).toBe(true)
  await expect(pasurOption(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(pasurOption(page)).toHaveAttribute('aria-pressed', 'true')

  let primary = false
  for (let press = 0; press < 8 && !primary; press += 1) {
    await page.keyboard.press('Shift+Tab')
    primary = ['Play', 'Resume match'].includes(await focusedText(page))
  }
  expect(primary, 'the primary action is behind the picker').toBe(true)
  if ((await focusedText(page)) === 'Resume match') {
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'New match' })).toBeFocused()
  } else {
    await expect(playButton(page)).toBeFocused()
  }
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('table')).toBeVisible()
  await expect(page.getByTestId('table')).toHaveAttribute('data-game', 'pasur')

  let pickerUsed = false
  let summaryUsed = false
  let played = 0
  let pressedCard: string | null = null
  const deadline = Date.now() + 240_000
  while (Date.now() < deadline) {
    const state = await domState(page)
    if (state.end) break
    if (state.picker) {
      await expect(page.getByTestId('capture-option').first()).toBeFocused()
      if (!pickerUsed) {
        expect(pressedCard, 'the card that opened the picker was recorded').not.toBeNull()
        await page.keyboard.press('Escape')
        await expect(page.getByTestId('capture-picker')).toHaveCount(0)
        await expect
          .poll(async () =>
            page.evaluate(() => {
              const element = document.activeElement
              return element instanceof HTMLElement &&
                element.matches('[data-testid="hand-rail"] .card-button')
                ? element.getAttribute('aria-label')
                : null
            }),
          )
          .toBe(pressedCard)
        await page.keyboard.press('Enter')
        await expect(page.getByTestId('capture-picker')).toBeVisible()
        await expect(page.getByTestId('capture-option').first()).toBeFocused()
      }
      const before = await tableSeq(page)
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('capture-picker')).toHaveCount(0)
      await waitForDomOutcome(page, before)
      await expect
        .poll(async () =>
          page.evaluate((label) => {
            const element = document.activeElement
            if (!(element instanceof HTMLElement)) return 'none'
            if (element.matches('[data-testid="table"]')) return 'table'
            if (element.matches('[data-testid="hand-rail"] .card-button')) {
              if (element.getAttribute('aria-label') === label) return 'trigger'
              if (element.dataset.legal === 'true') return 'legal'
            }
            return 'other'
          }, pressedCard),
        )
        .toMatch(/^(trigger|legal|table)$/)
      pickerUsed = true
      continue
    }
    if (state.summary) {
      expect(await tabTo(page, '[data-testid="begin-next-deal"]'), 'Next deal is a Tab stop').toBe(
        true,
      )
      const before = await tableSeq(page)
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('hand-summary')).toBeHidden({ timeout: 10_000 })
      await waitForDomOutcome(page, before)
      summaryUsed = true
      continue
    }
    if (state.legal) {
      if (!(await tabTo(page, '[data-testid="hand-rail"] .card-button[data-legal="true"]', 20))) {
        // The turn can move while tabbing; read the DOM again instead of failing on a stale read.
        await page.waitForTimeout(10)
        continue
      }
      const before = await tableSeq(page)
      pressedCard = await page.evaluate(
        () => document.activeElement?.getAttribute('aria-label') ?? null,
      )
      await page.keyboard.press('Enter')
      await waitForDomOutcome(page, before)
      played += 1
      continue
    }
    await page.waitForTimeout(15)
  }

  await expect(page.getByTestId('match-end')).toBeVisible({ timeout: 20_000 })
  expect({ pickerUsed, summaryUsed }, 'picker and summary were driven by keys').toEqual({
    pickerUsed: true,
    summaryUsed: true,
  })
  expect(played).toBeGreaterThan(0)
  expect(
    await page.evaluate(() => (window as Window & { __pointer?: number }).__pointer ?? 0),
    'no pointer event reached the page',
  ).toBe(0)
  expect(await tabTo(page, '[data-testid="play-again"]', 30), 'the end screen is a keyboard stop').toBe(
    true,
  )
})
