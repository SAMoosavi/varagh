import { describe, expect, it, vi } from 'vitest'
import type { Card } from '../cards'
import type { DealSummary, LastAction, PasurState } from '../games/registry'
import type { View } from '../ipc/types'

// Board and announce reach i18n, which reads storage and the document at import time.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
vi.stubGlobal('document', { documentElement: {} })
const { announcementOf } = await import('../games/pasur/announce')
const { optionsFor } = await import('../games/pasur/Board')

const C = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit })

const pasurState = (over: Partial<PasurState> = {}): PasurState & { game: 'pasur' } => ({
  game: 'pasur',
  phase: 'playing',
  target: 62,
  hand_no: 1,
  current: 0,
  table: [],
  deck_count: 40,
  hand_counts: [4, 4],
  pile_counts: [0, 0],
  surs: [0, 0],
  scores: [0, 0],
  your_hand: [],
  legal: [],
  last_action: null,
  last_deal: null,
  winner: null,
  ...over,
})

const view = (over: Partial<PasurState> = {}, seq = 1): View => ({
  seq,
  turn: 'human',
  difficulty: 'normal',
  state: pasurState(over),
})

const action = (over: Partial<LastAction> = {}): LastAction => ({
  seat: 0,
  card: C('5', 'clubs'),
  take: [],
  sur: false,
  no_sur: null,
  sweep: [],
  sweeper: null,
  dealt: false,
  ...over,
})

const deal = (): DealSummary => ({
  hand_no: 1,
  scores: [
    {
      clubs: 4,
      club_points: 0,
      aces: 1,
      jacks: 0,
      two_club_points: 0,
      ten_diamond_points: 0,
      surs: 0,
      sur_points: 0,
      total: 1,
      cards: 10,
    },
    {
      clubs: 9,
      club_points: 7,
      aces: 3,
      jacks: 4,
      two_club_points: 2,
      ten_diamond_points: 3,
      surs: 1,
      sur_points: 5,
      total: 24,
      cards: 15,
    },
  ],
  totals: [1, 24],
  next_first: 0,
})

describe('Pasur helpers', () => {
  it('offers every take of a card, and nothing for a card the engine did not list', () => {
    const state = pasurState({
      legal: [
        { card: C('5', 'clubs'), take: [C('6', 'clubs')] },
        { card: C('5', 'clubs'), take: [C('6', 'spades')] },
        { card: C('2', 'hearts'), take: [] },
      ],
    })
    expect(optionsFor(state, C('5', 'clubs')).map((move) => move.take)).toEqual([
      [C('6', 'clubs')],
      [C('6', 'spades')],
    ])
    expect(optionsFor(state, C('A', 'hearts'))).toEqual([])
  })

  it('announces a sweep to the seat the engine named, and stays quiet with nothing swept', () => {
    const swept = (sweeper: number | null) =>
      view(
        {
          current: 1,
          last_action: action({
            seat: 0,
            sweep: [C('2', 'clubs'), C('8', 'diamonds'), C('5', 'clubs')],
            sweeper,
          }),
        },
        2,
      )
    // The actor played the final card and receives the sweep itself.
    expect(announcementOf(view({ current: 1 }), swept(0), 'en')).toBe(
      'Table swept to You: 3 cards.',
    )
    // The opponent received the sweep.
    expect(announcementOf(view({ current: 1 }), swept(1), 'en')).toBe(
      'Table swept to Opponent: 3 cards.',
    )
    // An empty table/sweep is a no-op: never guess the other seat.
    const empty = view(
      { current: 1, last_action: action({ seat: 0, sweep: [], sweeper: null }) },
      2,
    )
    expect(announcementOf(view({ current: 1 }), empty, 'en')).toBeNull()
  })

  it('announces the sur and both no-sur reasons with the card and seat named', () => {
    const sur = view(
      {
        last_action: action({
          seat: 1,
          card: C('7', 'hearts'),
          take: [C('4', 'hearts')],
          sur: true,
        }),
      },
      2,
    )
    expect(announcementOf(view(), sur, 'en')).toBe(
      'Opponent cleared the table with 7 of Hearts for a sur.',
    )

    const jack = view({ last_action: action({ card: C('J', 'spades'), no_sur: 'jack' }) }, 2)
    expect(announcementOf(view(), jack, 'en')).toBe(
      'You cleared the table with Jack of Spades — no sur from a jack.',
    )

    const last = view({ last_action: action({ card: C('K', 'spades'), no_sur: 'last' }) }, 2)
    expect(announcementOf(view(), last, 'en')).toBe(
      'You cleared the table with King of Spades on the last wave — no sur.',
    )
  })

  it('announces the deal score, the match result and the turn, in the current language', () => {
    const ended = view({ phase: 'deal_complete', last_deal: deal(), scores: [1, 24] }, 2)
    expect(announcementOf(view(), ended, 'en')).toBe('Deal over: 1 to 24. Match: 1 to 24.')
    expect(announcementOf(view(), ended, 'fa')).toBe(
      'دست تمام شد: ۱ به ۲۴. مسابقه: ۱ به ۲۴.',
    )

    const won = view({ phase: 'match_complete', winner: 0, scores: [62, 40] }, 2)
    expect(announcementOf(view(), won, 'en')).toBe('Match over: you won, 62 to 40.')
    const lost = view({ phase: 'match_complete', winner: 1, scores: [7, 73] }, 2)
    expect(announcementOf(view(), lost, 'en')).toBe('Match over: the opponent won, 73 to 7.')

    expect(announcementOf(view({ current: 1 }), view({ current: 0 }, 2), 'en')).toBe('Your turn.')
  })

  it('announces the final action on a deal end and a match end', () => {
    const sweepAction = action({
      seat: 0,
      sweep: [C('2', 'clubs'), C('8', 'diamonds'), C('5', 'clubs')],
      sweeper: 1,
    })
    const dealEnd = view(
      {
        phase: 'deal_complete',
        scores: [1, 24],
        last_deal: deal(),
        last_action: sweepAction,
      },
      2,
    )
    expect(announcementOf(view(), dealEnd, 'en')).toBe(
      'Deal over: 1 to 24. Match: 1 to 24. Table swept to Opponent: 3 cards.',
    )
    expect(announcementOf(view(), dealEnd, 'fa')).toBe(
      'دست تمام شد: ۱ به ۲۴. مسابقه: ۱ به ۲۴. میز به حریف جارو شد: ۳ ورق.',
    )

    const lastNoSur = action({
      seat: 0,
      card: C('K', 'spades'),
      take: [C('2', 'clubs')],
      no_sur: 'last',
    })
    const noSurDealEnd = view(
      {
        phase: 'deal_complete',
        scores: [1, 24],
        last_deal: deal(),
        last_action: lastNoSur,
      },
      2,
    )
    expect(announcementOf(view(), noSurDealEnd, 'en')).toBe(
      'Deal over: 1 to 24. Match: 1 to 24. You cleared the table with King of Spades on the last wave — no sur.',
    )

    const matchEnd = view(
      {
        phase: 'match_complete',
        winner: 0,
        scores: [62, 40],
        last_action: sweepAction,
      },
      2,
    )
    expect(announcementOf(view(), matchEnd, 'en')).toBe(
      'Match over: you won, 62 to 40. Table swept to Opponent: 3 cards.',
    )
  })

  it('announces a final-card jack no-sur at a deal end and a match end in both locales', () => {
    const jack = action({
      seat: 0,
      card: C('J', 'spades'),
      take: [C('2', 'clubs')],
      no_sur: 'jack',
    })
    const dealEnd = view(
      {
        phase: 'deal_complete',
        scores: [1, 24],
        last_deal: deal(),
        last_action: jack,
      },
      2,
    )
    expect(announcementOf(view(), dealEnd, 'en')).toBe(
      'Deal over: 1 to 24. Match: 1 to 24. You cleared the table with Jack of Spades — no sur from a jack.',
    )
    expect(announcementOf(view(), dealEnd, 'fa')).toBe(
      'دست تمام شد: ۱ به ۲۴. مسابقه: ۱ به ۲۴. شما با سرباز پیک میز را خالی کرد — سور نیست چون سرباز بود.',
    )

    const matchEnd = view(
      {
        phase: 'match_complete',
        winner: 0,
        scores: [62, 40],
        last_action: jack,
      },
      2,
    )
    expect(announcementOf(view(), matchEnd, 'en')).toBe(
      'Match over: you won, 62 to 40. You cleared the table with Jack of Spades — no sur from a jack.',
    )
    expect(announcementOf(view(), matchEnd, 'fa')).toBe(
      'بازی تمام شد: شما بردید، ۶۲ به ۴۰. شما با سرباز پیک میز را خالی کرد — سور نیست چون سرباز بود.',
    )
  })

  it('appends your turn to an opponent capture or refill while keeping the action sentence', () => {
    const opponentTake = view(
      {
        current: 0,
        last_action: action({
          seat: 1,
          card: C('7', 'hearts'),
          take: [C('4', 'hearts')],
        }),
      },
      2,
    )
    expect(announcementOf(view({ current: 1 }), opponentTake, 'en')).toBe(
      'Opponent played 7 of Hearts and took 4 of Hearts. Your turn.',
    )
    expect(announcementOf(view({ current: 1 }), opponentTake, 'fa')).toBe(
      'حریف 7 دل را بازی کرد و 4 دل را برد. نوبت شماست.',
    )

    const opponentSur = view(
      {
        current: 0,
        last_action: action({
          seat: 1,
          card: C('7', 'hearts'),
          take: [C('4', 'hearts')],
          sur: true,
        }),
      },
      2,
    )
    expect(announcementOf(view({ current: 1 }), opponentSur, 'en')).toBe(
      'Opponent cleared the table with 7 of Hearts for a sur. Your turn.',
    )
    const opponentJack = view(
      {
        current: 0,
        last_action: action({
          seat: 1,
          card: C('J', 'spades'),
          no_sur: 'jack',
        }),
      },
      2,
    )
    expect(announcementOf(view({ current: 1 }), opponentJack, 'en')).toBe(
      'Opponent cleared the table with Jack of Spades — no sur from a jack. Your turn.',
    )
    const opponentLast = view(
      {
        current: 0,
        last_action: action({
          seat: 1,
          card: C('K', 'spades'),
          no_sur: 'last',
        }),
      },
      2,
    )
    expect(announcementOf(view({ current: 1 }), opponentLast, 'en')).toBe(
      'Opponent cleared the table with King of Spades on the last wave — no sur. Your turn.',
    )

    const dealtToHuman = view(
      {
        current: 0,
        last_action: action({ seat: 0, card: C('5', 'clubs'), dealt: true }),
      },
      2,
    )
    expect(announcementOf(view({ current: 0 }), dealtToHuman, 'en')).toBe(
      'Four new cards dealt. Your turn.',
    )
    expect(announcementOf(view({ current: 1 }), dealtToHuman, 'en')).toBe(
      'Four new cards dealt. Your turn.',
    )

    const humanMove = view(
      {
        current: 1,
        last_action: action({
          seat: 0,
          card: C('5', 'clubs'),
          take: [C('6', 'hearts')],
        }),
      },
      2,
    )
    const own = announcementOf(view({ current: 0 }), humanMove, 'en')
    expect(own).toBe('You played 5 of Clubs and took 6 of Hearts.')
    expect(own).not.toContain('Your turn.')
  })
})
