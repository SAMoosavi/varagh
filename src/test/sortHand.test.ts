import { expect, it } from 'vitest'
import { cardKey, type Card } from '../cards/types'
import { sortHand } from '../cards/sortHand'

const card = (rank: Card['rank'], suit: Card['suit']): Card => ({ rank, suit })
const keys = (cards: Card[]): string[] => cards.map(cardKey)
const sorted = (cards: Card[]): string[] => keys(sortHand(cards))

it('groups by suit then rank, without adding or losing a card', () => {
  const dealt = [
    card('7', 'hearts'),
    card('A', 'spades'),
    card('K', 'hearts'),
    card('2', 'clubs'),
    card('A', 'hearts'),
  ]
  expect(sorted(dealt)).toEqual(
    // Suit groups follow the deck's own order (hearts, diamonds, spades, clubs); ranks are high to low.
    keys([card('A', 'hearts'), card('K', 'hearts'), card('7', 'hearts'), card('A', 'spades'), card('2', 'clubs')]),
  )
  expect(sorted(dealt)).toHaveLength(dealt.length)
  expect(new Set(sorted(dealt))).toEqual(new Set(keys(dealt)))
})

it('is deterministic and leaves the dealt array alone', () => {
  const dealt = [card('3', 'diamonds'), card('K', 'clubs'), card('J', 'diamonds')]
  const order = sorted(dealt)
  expect(sorted([...dealt].reverse())).toEqual(order)
  expect(keys(dealt)).toEqual(['3diamonds', 'Kclubs', 'Jdiamonds'])
})
