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

  'auction.title': 'Auction',
  'auction.turn': '{name} is bidding',
  'auction.yourTurn': 'Your turn to bid',
  'auction.best': 'Highest bid',
  'auction.noBid': 'No bid yet',
  'auction.passed': 'Passed',
  'auction.waiting': '—',
  'auction.pass': 'Pass',
  'auction.forced': 'Everyone passed — the last seat must open at 100.',

  'discard.title': 'Discard four cards',
  'discard.count': '{count} of 4 selected',
  'discard.undo': 'Undo',
  'discard.confirm': 'Discard',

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
  'help.vocab.haraj': 'The auction that sets the hand\'s contract: bids in fifths from 100 to 165, or a pass.',
  'help.vocab.zamin': 'The widow: the four cards left after the deal. The declarer takes them and discards four face down.',
  'help.vocab.declarer': 'The declarer: the highest bidder, whose team must reach the bid.',
  'help.vocab.pas': 'A final no-bid for the hand; when all four pass, the last seat must bid 100.',
  'help.vocab.result': "The contract's result: the declarer team reached its bid (made) or did not (failed).",

  'help.shelem.title': 'Shelem',
  'help.shelem.deal.title': 'Deal and card points',
  'help.shelem.deal.body': 'Shelem is also played by four players in two partnerships, with a 52-card deck, anticlockwise. Each player receives 12 cards in batches of 4, and 4 cards form the widow. Cards score: ace 10, ten 10, five 5, all others 0. Each trick is worth a further 5, so 165 points are in play.',
  'help.shelem.bidding.title': 'Bidding',
  'help.shelem.bidding.body': "The auction starts with the first seat and runs in fifths from 100 to 165. A pass is final for the hand; if the three seats before the last one have passed, the last seat must bid 100 and cannot pass. The highest bidder is the declarer: they take the four widow cards and discard four face down. That discard counts as the declarer team's first trick, card points included.",
  'help.shelem.score.title': 'Play and scoring',
  'help.shelem.score.body': 'The declarer leads, and the suit of the first card led becomes trump. Tricks follow the Hokm rules above: follow suit if able; the highest trump wins, otherwise the highest card of the suit led. Each side scores the card points of the tricks it won plus 5 per trick. A declarer team that reaches its bid scores exactly what it made — the bid is a floor, never a bonus. A team that fails scores nothing for the hand, and the opponents keep what they made. Taking all 13 tricks scores 330, the opponents 0. The match ends at 1200 points, fixed in this app; the doubled variant is not played here.',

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
  'trump.unset': 'Trump not set',

  // AC-48: one spoken sentence per view transition; `{…}` names are filled by the game's own
  // announce module, so the whole sentence still lives in the dictionary.
  'announce.trump': 'Trump is {suit}.',
  'announce.yourTurn': 'Your turn.',
  'announce.bid': '{name} bid {value}.',
  'announce.pass': '{name} passed.',
  'announce.contract':
    '{name} won the auction at {value} and discards four cards. Trump is not set until the first lead.',
  'announce.auctionTurn': 'Your turn to bid.',
  'announce.forced': 'Everyone passed: you must open at {value}.',
  'announce.discardDone': 'Discard done. Trump is not set until the first lead.',
  'announce.trick': '{seat} won the trick for {team}. Tricks: {tricks}.',
  'announce.teamYou': 'your team',
  'announce.teamThem': 'the opponents',
  'announce.shelemMade': '{name} made the bid of {value}. Hand points {ours} to {theirs}.',
  'announce.shelemFailed': '{name} failed the bid of {value}. Hand points {ours} to {theirs}.',
  'announce.slam': 'Slam.',
  'announce.matchWon': 'Match over: you won, {ours} to {theirs}.',
  'announce.matchLost': 'Match over: the opponents won, {theirs} to {ours}.',

  'summary.title': 'Hand complete',
  'summary.tricks': 'Tricks',
  'summary.shelem.cardPoints': 'Card points',
  'summary.shelem.trickPoints': 'Trick points',
  'summary.shelem.score': 'Hand score',
  'summary.shelem.bid': 'Bid',
  'summary.shelem.made': 'Made',
  'summary.shelem.failed': 'Failed',
  'summary.shelem.slam': 'Slam — all thirteen tricks',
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
