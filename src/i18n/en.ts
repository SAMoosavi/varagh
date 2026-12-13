// Source-of-truth dictionary. `fa` is typed against this key set, so a missing or extra key
// fails `pnpm build` (AC-10); never add a runtime fallback that would hide one.
export const en = {
  'menu.play': 'Play',
  'menu.help': 'Help',
  'menu.difficulty': 'Bot difficulty',
  'menu.language': 'Language',

  'difficulty.easy': 'Easy',
  'difficulty.normal': 'Normal',
  'difficulty.hard': 'Hard',

  'table.title': 'Hokm',

  'seat.you': 'You',
  'seat.partner': 'Partner',
  // Sample opponents. Seats mirror in RTL, so no seat label may encode a direction (design brief).
  'seat.opponentLeft': 'Arash',
  'seat.opponentRight': 'Parisa',
  'seat.yourTurn': 'Your turn',
  'seat.hakem': 'Hakem',

  // AC-11 vocabulary: seeded here for the Help table (T5), cards (T4) and scoring labels (T8).
  'suit.hearts': 'Hearts',
  'suit.diamonds': 'Diamonds',
  'suit.spades': 'Spades',
  'suit.clubs': 'Clubs',
  'rank.ace': 'Ace',
  'rank.king': 'King',
  'rank.queen': 'Queen',
  'rank.jack': 'Jack',
  'card.name': '{rank} of {suit}',
  'score.kot': 'Kot',
  'score.hakemKoti': 'Hakem-koti',

  // Dev proof surface for the deck; card ranks stay Latin on the painted face (AC-12).
  'gallery.title': 'Card gallery',
  'gallery.back': 'Card back',
  'gallery.grayscale': 'Grayscale',
  'gallery.hand': 'Hand cards',
}

export type Dict = typeof en
export type Key = keyof Dict
