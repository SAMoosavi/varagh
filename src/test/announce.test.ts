import { describe, expect, it, vi } from 'vitest'
import type { Seat } from '../game/ring'
import type {
  AnyState,
  AuctionView,
  BidelHandSummary,
  BidelState,
  HokmHandSummary,
  HokmState,
  ShelemHandSummary,
  ShelemState,
} from '../games/registry'
import type { View } from '../ipc/types'

// announce.ts reaches i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { announcementOf: bidelAnnouncementOf } = await import('../games/bidel/announce')
const { announcementOf: hokmAnnouncementOf } = await import('../games/hokm/announce')
const { announcementOf: shelemAnnouncementOf } = await import('../games/shelem/announce')

const envelope = (state: AnyState): View => ({
  seq: 1,
  turn: 'idle',
  difficulty: 'easy',
  state,
})

const hokmState = (over: Partial<HokmState> = {}): HokmState & { game: 'hokm' } => ({
  game: 'hokm',
  phase: 'playing',
  target: 7,
  scores: [0, 0],
  hand_no: 1,
  hakem: 'south',
  dealer: 'south',
  trump: 'hearts',
  current: 'south',
  trick: null,
  last_trick: null,
  your_hand: [],
  legal: [],
  hand_counts: [13, 13, 13, 13],
  tricks_won: [0, 0],
  last_hand: null,
  winner: null,
  ...over,
})

const view = (over: Partial<HokmState> = {}): View => envelope(hokmState(over))

const AUCTION: AuctionView = {
  high: null,
  bids: [null, null, null, null],
  passed: [false, false, false, false],
  legal_bids: [100, 105, 110, 115, 120, 125, 130, 135, 140, 145, 150, 155, 160, 165],
  may_pass: true,
  declarer: null,
}

/** A Shelem view: an auction exists from the deal, and trump is unset until the first lead (A8). */
const shelemState = (over: Partial<ShelemState> = {}): ShelemState & { game: 'shelem' } => ({
  game: 'shelem',
  phase: 'playing',
  target: 1200,
  scores: [0, 0],
  hand_no: 1,
  dealer: 'south',
  trump: null,
  current: 'south',
  trick: null,
  last_trick: null,
  your_hand: [],
  legal: [],
  hand_counts: [13, 13, 13, 13],
  tricks_won: [0, 0],
  last_hand: null,
  auction: AUCTION,
  winner: null,
  ...over,
})

const shelem = (over: Partial<ShelemState> = {}): View => envelope(shelemState(over))

describe('live announcements (AC-48)', () => {
  it('says the trump once, in the current language', () => {
    expect(hokmAnnouncementOf(view({ trump: null }), view({ trump: 'hearts' }), 'en')).toBe(
      'Trump is Hearts.',
    )
  })

  it('says whose turn it is when it becomes yours', () => {
    const before = view({ current: 'east' })
    expect(hokmAnnouncementOf(before, view({ current: 'south' }), 'en')).toBe('Your turn.')
  })

  it('names the trick winner, the side and the running count', () => {
    const before = view({ trick: { led_by: 'south', led_suit: 'clubs', plays: [] } })
    const after = view({
      trick: null,
      last_trick: {
        plays: [
          ['north', { rank: 'A', suit: 'clubs' }],
          ['west', { rank: '5', suit: 'clubs' }],
          ['south', { rank: '2', suit: 'clubs' }],
          ['east', { rank: '9', suit: 'clubs' }],
        ],
        winner: 'east',
      },
      tricks_won: [1, 2],
    })
    expect(hokmAnnouncementOf(before, after, 'en')).toBe('Parisa won the trick for the opponents. Tricks: 2.')
  })

  it('reports the hand and the score, then the match result', () => {
    const hand: HokmHandSummary = {
      hand_no: 1,
      tricks: [7, 5],
      points: [1, 0],
      kot: null,
      next_hakem: 'south',
      next_dealer: 'south',
    }
    const ended = view({ phase: 'hand_complete', last_hand: hand, scores: [1, 0] })
    expect(hokmAnnouncementOf(view(), ended, 'en')).toBe(
      'Hand over: 7 tricks to 5. Match 1 to 0.',
    )

    const over = view({ phase: 'match_complete', winner: 'a', scores: [7, 3] })
    expect(hokmAnnouncementOf(ended, over, 'en')).toBe('Match over: you won, 7 to 3.')
    expect(hokmAnnouncementOf(ended, view({ phase: 'match_complete', winner: 'b', scores: [3, 7] }), 'en')).toBe(
      'Match over: the opponents won, 7 to 3.',
    )
  })

  it("reports a Shelem contract's result, not its tricks (AC-41)", () => {
    const hand = (over: Partial<ShelemHandSummary> = {}): ShelemHandSummary => ({
      hand_no: 1,
      tricks: [8, 5],
      points: [105, 60],
      next_dealer: 'east',
      shelem: {
        declarer: 'south',
        bid: 100,
        card_points: [65, 35],
        trick_points: [40, 25],
        made: true,
        slam: false,
      },
      ...over,
    })
    const before = shelem({ phase: 'playing' })
    const made = shelem({ phase: 'hand_complete', last_hand: hand(), scores: [105, 60] })
    expect(shelemAnnouncementOf(before, made, 'en')).toBe(
      'You made the bid of 100. Hand points 105 to 60.',
    )

    const failed = shelem({
      phase: 'hand_complete',
      last_hand: hand({
        points: [0, 85],
        shelem: { ...hand().shelem, bid: 150, made: false },
      }),
      scores: [0, 85],
    })
    expect(shelemAnnouncementOf(before, failed, 'en')).toBe(
      'You failed the bid of 150. Hand points 0 to 85.',
    )

    const slam = shelem({
      phase: 'hand_complete',
      last_hand: hand({ tricks: [13, 0], points: [330, 0], shelem: { ...hand().shelem, slam: true } }),
      scores: [330, 0],
    })
    expect(shelemAnnouncementOf(before, slam, 'en')).toBe(
      'Slam. You made the bid of 100. Hand points 330 to 0.',
    )
  })

  it('speaks the same event in Persian, with Persian names and digits', () => {
    const before = view({ trick: { led_by: 'south', led_suit: 'clubs', plays: [] } })
    const after = view({
      trick: null,
      last_trick: {
        plays: [
          ['north', { rank: 'A', suit: 'clubs' }],
          ['west', { rank: '5', suit: 'clubs' }],
          ['south', { rank: '2', suit: 'clubs' }],
          ['east', { rank: '9', suit: 'clubs' }],
        ],
        winner: 'east',
      },
      tricks_won: [1, 2],
    })
    const said = hokmAnnouncementOf(before, after, 'fa') ?? ''
    expect(said).toContain('دست را برای')
    expect(said).toContain('تیم مقابل')
    expect(said, 'Persian digits in a spoken count').toContain('۲')
  })

  it('prefers the bigger event when several happened in one view', () => {
    // Trump called and the turn became yours in the same view: the call is the news.
    const before = view({ trump: null, current: 'east' })
    const after = view({ trump: 'hearts', current: 'south' })
    expect(hokmAnnouncementOf(before, after, 'en')).toBe('Trump is Hearts.')

    // The hand ended on the trick just played: the summary is the news, not that trick.
    const hand: HokmHandSummary = {
      hand_no: 1,
      tricks: [7, 5],
      points: [1, 0],
      kot: null,
      next_hakem: 'south',
      next_dealer: 'south',
    }
    const played = view({ trick: { led_by: 'south', led_suit: 'clubs', plays: [] } })
    const ended = view({ phase: 'hand_complete', last_hand: hand, trick: null })
    expect(hokmAnnouncementOf(played, ended, 'en')).toContain('Hand over')
  })

  it('announces the auction in words a player can act on (AC-41)', () => {
    const auction = shelemState().auction

    // Our turn, with the bids the engine offered, and the forced opening said out loud.
    const before = shelem({ current: 'east' })
    expect(shelemAnnouncementOf(before, shelem({ current: 'south' }), 'en')).toBe('Your turn to bid.')
    const forced = shelem({
      current: 'south',
      auction: { ...auction, may_pass: false },
    })
    expect(shelemAnnouncementOf(before, forced, 'en')).toBe(
      'Everyone passed: you must open at 100.',
    )

    // A bid that did not hand us the turn is named with its value.
    const bid = shelem({
      current: 'west',
      auction: { ...auction, bids: [null, 100, null, null], high: { seat: 'east', amount: 100 } },
    })
    expect(shelemAnnouncementOf(shelem({ current: 'east' }), bid, 'en')).toBe('Parisa bid 100.')

    // The contract names the declarer, the value, the exchange and the fact trump is still unset.
    const closed = shelem({
      phase: 'discard',
      current: 'east',
      auction: {
        ...auction,
        bids: [null, 100, null, null],
        high: { seat: 'east', amount: 100 },
        declarer: 'east',
      },
    })
    const open = shelem({
      current: 'west',
      auction: {
        ...auction,
        bids: [null, 100, null, null],
        high: { seat: 'east', amount: 100 },
      },
    })
    expect(shelemAnnouncementOf(open, closed, 'en')).toBe(
      'Parisa won the auction at 100 and discards four cards. Trump is not set until the first lead.',
    )

    // The discard done, still without a trump and without naming a card.
    const playing = shelem({ phase: 'playing', current: 'east', hand_counts: [12, 15, 12, 12] })
    expect(shelemAnnouncementOf(closed, playing, 'en')).toBe(
      'Discard done. Trump is not set until the first lead.',
    )
  })

  it('stays silent when nothing worth saying changed', () => {
    expect(hokmAnnouncementOf(view(), view(), 'en')).toBeNull()
    expect(hokmAnnouncementOf(view({ hand_no: 2 }), view({ hand_no: 2 }), 'en')).toBeNull()
  })
})

describe('Bidel announcements (AC-10, AC-11, AC-13)', () => {
  const bidelState = (over: Partial<BidelState> = {}): BidelState & { game: 'bidel' } => ({
    game: 'bidel',
    phase: 'playing',
    target: 100,
    hand_no: 1,
    dealer: 'south',
    current: 'south',
    trick: null,
    last_trick: null,
    your_hand: [],
    legal: [],
    hand_counts: [13, 13, 13, 13],
    last_hand: null,
    penalties: [0, 0, 0, 0],
    bidel_winner: null,
    hearts_broken: false,
    first_trick: false,
    pass_direction: null,
    ...over,
  })
  const bidel = (over: Partial<BidelState> = {}): View => envelope(bidelState(over))

  const hand = (penalty: [number, number, number, number], moon: Seat | null): BidelHandSummary => ({
    hand_no: 1,
    next_dealer: 'east',
    bidel: { penalty, moon },
  })

  it('says who took what, seat by seat, and never a trick count or a team pair', () => {
    const before = bidel({ phase: 'playing' })
    const ended = bidel({
      phase: 'hand_complete',
      last_hand: hand([12, 8, 6, 0], null),
      penalties: [-50, -40, -30, -20],
    })
    const said = bidelAnnouncementOf(before, ended, 'en') ?? ''
    expect(said).toBe(
      'Hand over: You \u206612\u2069, Parisa \u20668\u2069, Partner \u20666\u2069, Arash \u20660\u2069. Totals: You \u2066−50\u2069, Parisa \u2066−40\u2069, Partner \u2066−30\u2069, Arash \u2066−20\u2069.',
    )
    expect(said, 'a Bidel sentence names no team and no tricks').not.toMatch(/trick/i)
  })

  it('says the moon in words before the hand totals', () => {
    const before = bidel({ phase: 'playing' })
    const ended = bidel({
      phase: 'hand_complete',
      last_hand: hand([0, 26, 26, 26], 'south'),
      penalties: [0, -26, -26, -26],
    })
    expect(bidelAnnouncementOf(before, ended, 'en')).toBe(
      'You took every penalty card — the others take 26. Hand over: You \u20660\u2069, Parisa \u206626\u2069, Partner \u206626\u2069, Arash \u206626\u2069. Totals: You \u20660\u2069, Parisa \u2066−26\u2069, Partner \u2066−26\u2069, Arash \u2066−26\u2069.',
    )
  })

  it('names the winning seat, or says the match is drawn', () => {
    const ended = bidel({ phase: 'hand_complete' })
    const won = bidel({ phase: 'match_complete', penalties: [-90, -110, -70, -60], bidel_winner: 'north' })
    expect(bidelAnnouncementOf(ended, won, 'en')).toBe(
      'Match over. Partner won with \u2066−70\u2069. Totals: You \u2066−90\u2069, Parisa \u2066−110\u2069, Partner \u2066−70\u2069, Arash \u2066−60\u2069.',
    )
    const drawn = bidel({ phase: 'match_complete', penalties: [-100, -110, -100, -120], bidel_winner: null })
    expect(bidelAnnouncementOf(ended, drawn, 'en')).toBe(
      'Match over. The match is drawn. Totals: You \u2066−100\u2069, Parisa \u2066−110\u2069, Partner \u2066−100\u2069, Arash \u2066−120\u2069.',
    )
  })

  it('speaks the same Bidel hand in Persian, with Persian digits', () => {
    const before = bidel({ phase: 'playing' })
    const ended = bidel({
      phase: 'hand_complete',
      last_hand: hand([12, 8, 6, 0], null),
      penalties: [-50, -40, -30, -20],
    })
    const said = bidelAnnouncementOf(before, ended, 'fa') ?? ''
    expect(said).toContain('دور تمام شد')
    expect(said).toContain('۱۲')
    expect(said, 'the minus is U+2212 before Persian digits').toContain('\u2212۵۰')
    expect(said).toContain('، ')
  })
})
