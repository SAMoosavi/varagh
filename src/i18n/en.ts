// Shared shell dictionary. Game-owned strings live in `src/games/<id>/i18n.ts` and are merged in
// `dict.ts`; `fa` is typed against this key set, so a missing or extra key fails `pnpm build`.
// Never add a runtime fallback that would hide one.
export const en = {
  'menu.play': 'Play',
  'menu.help': 'Help',
  'menu.game': 'Game',
  'menu.difficulty': 'Bot difficulty',
  'menu.language': 'Language',

  'game.shelem': 'Shelem',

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

  // Dev proof surface for the deck; card ranks stay Latin on the painted face (AC-12).
  'gallery.title': 'Card gallery',
  'gallery.back': 'Card back',
  'gallery.grayscale': 'Grayscale',
  'gallery.hand': 'Hand cards',

  // Help (AC-40 to AC-44). Every rule sentence is traceable to research/card-games-rules.md;
  // anything the research does not settle stays out of the page.
  'help.title': 'Help',
  'help.back': 'Back',
  'help.index': 'Sections',
  'help.vocab.title': 'Card vocabulary',
  'help.vocab.term': 'Card term',
  'help.vocab.meaning': 'Meaning',

  'pause.title': 'Paused',
  'pause.resume': 'Resume',
  'menu.back': 'Menu',
  'menu.resume': 'Resume match',
  'menu.newMatch': 'New match',

  // Live match (T10). Data the board must show for the whole match: difficulty and hand number in
  // the header, trump as a pill in the table centre (AC-25, AC-37).
  'match.pause': 'Pause',
  'match.hand': 'Hand',
  'match.noMatch': 'No match in play.',
  'match.dealing': 'Dealing…',
  'match.error': 'That move was refused. Try again.',

  // AC-48: one spoken sentence per view transition; `{…}` names are filled by the game's own
  // announce module, so the whole sentence still lives in the dictionary.
  'announce.trump': 'Trump is {suit}.',
  'announce.yourTurn': 'Your turn.',
  'announce.trick': '{seat} won the trick for {team}. Tricks: {tricks}.',
  'announce.teamYou': 'your team',
  'announce.teamThem': 'the opponents',
  'announce.matchWon': 'Match over: you won, {ours} to {theirs}.',
  'announce.matchLost': 'Match over: the opponents won, {theirs} to {ours}.',

  'summary.title': 'Hand complete',
  'summary.tricks': 'Tricks',
  'summary.next': 'Next hand',

  'matchend.title': 'Match over',
  'matchend.won': 'You won the match',
  'matchend.lost': 'The opponents won',
  'matchend.finalScore': 'Final score',
  'matchend.hand': 'Winning hand',
  'matchend.replay': 'Play again',
}

export type Dict = typeof en
export type Key = keyof Dict
