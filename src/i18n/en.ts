// Source-of-truth dictionary. `fa` is typed against this key set, so a missing or extra key
// fails `pnpm build` (AC-10); never add a runtime fallback that would hide one.
export const en = {
  'menu.play': 'Play',
  'menu.help': 'Help',
  'menu.game': 'Game',
  'menu.difficulty': 'Bot difficulty',
  'menu.language': 'Language',

  'game.hokm': 'Hokm',
  'game.shelem': 'Shelem',
  'game.bidel': 'Bidel',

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

  // Bidel's exchange (AC-3): the direction is a rule, so it is named in words and drawn once.
  'pass.title': 'Pass three cards',
  'pass.count': '{count} of 3 selected',
  'pass.undo': 'Undo',
  'pass.confirm': 'Pass',
  'pass.direction': 'Pass {direction} this hand.',
  'pass.direction.right': 'to the right',
  'pass.direction.left': 'to the left',
  'pass.direction.across': 'across',
  'pass.waiting': 'Cards passed. Waiting for the other three players.',

  'seat.you': 'You',
  'seat.partner': 'Partner',
  // Sample opponents. Seats mirror in RTL, so no seat label may encode a direction (design brief).
  'seat.opponentLeft': 'Arash',
  'seat.opponentRight': 'Parisa',
  'seat.yourTurn': 'Your turn',
  'seat.hakem': 'Hakem',
  // Bidel's number is a score that counts down from 0: the unit is spoken beside it.
  'seat.penalty': 'Score',
  // The two Bidel states the board says in words, never by dimming or colour alone (AC-7, AC-8).
  'bidel.ban': 'First trick: no hearts and no Queen of Spades.',
  'bidel.heartsBroken': 'Hearts broken',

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

  // Help (AC-40 to AC-44). Every rule sentence is traceable to research/card-games-rules.md;
  // anything the research does not settle stays out of the page.
  'help.title': 'Help',
  'help.back': 'Back',
  'help.index': 'Sections',
  'help.hokm.title': 'Hokm',

  'help.deal.title': 'Deal and hâkem',
  'help.deal.body': 'Hokm is a trick-taking game for four players in two fixed partnerships, with partners sitting opposite each other. It uses a 52-card deck, ranked A K Q J 10 down to 2, and the ace is high. Play runs anticlockwise. The first hâkem is chosen at random and receives the first cards. The 52 cards are dealt in three rounds: 5 to each player, then 4, then 4.',

  'help.trump.title': 'Calling trump',
  'help.trump.body': 'The hâkem declares trump after seeing only the first 5 cards. The deal pauses for the call, and the remaining 8 cards are dealt afterwards.',

  'help.play.title': 'Playing a trick',
  'help.play.body': 'The hâkem leads the first trick. A player who holds a card of the suit led must follow suit; only a player with no card of that suit may play any card. The highest trump wins the trick. If no trump was played, the highest card of the suit led wins, and the winner leads the next trick.',

  'help.score.title': 'Scoring',
  'help.score.body': "A hand is 13 tricks and ends as soon as one team has won 7. A kot is the hâkem's team taking the first 7 tricks with the opponents taking none, and it scores 2 points. A hâkem-koti is the opponents taking the first 7 tricks, and it scores 3 points. Any other win scores 1 point. The first team to 7 points wins the match.",

  'help.rotation.title': 'Hâkem rotation',
  'help.rotation.body': "If the hâkem's team wins the hand, the hâkem keeps the role and the same dealer deals the next hand. If the other team wins, the role passes to the next seat anticlockwise and the previous hâkem deals.",

  'help.vocab.title': 'Card vocabulary',
  'help.vocab.term': 'Card term',
  'help.vocab.meaning': 'Meaning',
  'help.vocab.hakem': 'The trump caller; takes the first cards, calls trump and leads the first trick.',
  'help.vocab.hokm': 'The trump suit the hâkem calls; also called rang.',
  'help.vocab.kot': "The hâkem's team taking the first 7 tricks with the opponents taking none; 2 points.",
  'help.vocab.hokmKoti': 'Kot against the hâkem team; 3 points.',
  'help.vocab.hearts': 'Hearts.',
  'help.vocab.diamonds': 'Diamonds.',
  'help.vocab.spades': 'Spades.',
  'help.vocab.clubs': 'Clubs; also called khâj.',
  'help.vocab.ace': 'Ace, the highest card.',
  'help.vocab.king': 'King, next after the ace.',
  'help.vocab.queen': 'Queen, next after the king.',
  'help.vocab.jack': 'Jack, next after the queen.',
  'help.vocab.haraj': 'The auction that sets the hand\'s contract: bids in fifths from 100 to 165, or a pass.',
  'help.vocab.zamin': 'The widow: the four cards left after the deal. The declarer takes them and discards four face down.',
  'help.vocab.declarer': 'The declarer: the highest bidder, whose team must reach the bid.',
  'help.vocab.pas': 'A final no-bid for the hand; when all four pass, the last seat must bid 100.',
  'help.vocab.result': "The contract's result: the declarer team reached its bid (made) or did not (failed).",
  // Bidel (AC-19): the copy in specs/bidel/help-copy.md, pasted unchanged. The five vocabulary
  // meanings below are this task's own prose — the copy gives those terms only, no sense column.
  'help.vocab.bidel': 'This game: four players, each for themselves, no trump, and the fewest points lost wins.',
  'help.vocab.queenOfSpades': 'The one card worth 13 penalty points, to the seat that takes its trick.',
  'help.vocab.heartsBroken': 'A heart has gone on a trick led in another suit, so a heart may now be led.',
  'help.vocab.pass': "The three cards each seat gives to the same seat before a hand, blind of the others' choice.",
  'help.vocab.shootMoon': 'Taking all 26 penalty points: the shooter scores nothing for the hand and each opponent 26.',

  'help.shelem.title': 'Shelem',
  'help.shelem.deal.title': 'Deal and card points',
  'help.shelem.deal.body': 'Shelem is also played by four players in two partnerships, with a 52-card deck, anticlockwise. Each player receives 12 cards in batches of 4, and 4 cards form the widow. Cards score: ace 10, ten 10, five 5, all others 0. Each trick is worth a further 5, so 165 points are in play.',
  'help.shelem.bidding.title': 'Bidding',
  'help.shelem.bidding.body': "The auction starts with the first seat and runs in fifths from 100 to 165. A pass is final for the hand; if the three seats before the last one have passed, the last seat must bid 100 and cannot pass. The highest bidder is the declarer: they take the four widow cards and discard four face down. That discard counts as the declarer team's first trick, card points included.",
  'help.shelem.score.title': 'Play and scoring',
  'help.shelem.score.body': 'The declarer leads, and the suit of the first card led becomes trump. Tricks follow the Hokm rules above: follow suit if able; the highest trump wins, otherwise the highest card of the suit led. Each side scores the card points of the tricks it won plus 5 per trick. A declarer team that reaches its bid scores exactly what it made — the bid is a floor, never a bonus. A team that fails scores nothing for the hand, and the opponents keep what they made. Taking all 13 tricks scores 330, the opponents 0. The match ends at 1200 points, fixed in this app; the doubled variant is not played here.',

  'help.bidel.title': 'Bidel',
  'help.bidel.deal.title': 'Deal and passing',
  'help.bidel.deal.body': "Bidel is played by four players, each for themselves, with a 52-card deck, anticlockwise: 13 cards each and no trump. Before a hand each player gives three cards away at once, blind of the others' choice — to the right on the first hand, to the left on the second, across the table on the third, and on the fourth hand nobody passes. The cycle then starts again.",
  'help.bidel.play.title': 'Play',
  'help.bidel.play.body': 'Whoever holds the two of clubs leads it, and that card is the only one that can be played to the first trick. Follow suit if you can. You may not play a heart or the queen of spades to the first trick, and you may not lead a heart until one has been played on a trick led in another suit — until hearts are broken. The highest card of the suit led wins the trick; there is no trump.',
  'help.bidel.score.title': 'Scoring',
  'help.bidel.score.body': 'Every heart you take costs you 1 point and the queen of spades costs 13, so 26 points are lost at the table each hand. Everyone starts the match at 0 and each hand takes its points away, so no score is ever above 0 and the aim is to lose as little as possible. Take all 26 yourself and you have shot the moon: you lose nothing for the hand and each opponent loses 26. The match ends after the hand in which anyone reaches −100; the score closest to 0 wins, and if two players are level the smaller loss in that last hand decides.',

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
  'trump.title': 'Choose trump',
  'trump.unset': 'Trump not set',

  // AC-48: one spoken sentence per view transition; `{…}` names are filled by
  // src/games/legacy/announce.ts, so the whole sentence still lives in the dictionary.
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
  'announce.bidelTrick': '{seat} won the trick with {card}.',
  'announce.teamYou': 'your team',
  'announce.teamThem': 'the opponents',
  'announce.hand': 'Hand over: {ours} tricks to {theirs}. Match {ourScore} to {theirScore}.',
  'announce.shelemMade': '{name} made the bid of {value}. Hand points {ours} to {theirs}.',
  'announce.shelemFailed': '{name} failed the bid of {value}. Hand points {ours} to {theirs}.',
  'announce.slam': 'Slam.',
  'announce.matchWon': 'Match over: you won, {ours} to {theirs}.',
  'announce.matchLost': 'Match over: the opponents won, {theirs} to {ours}.',
  'announce.bidelHand': 'Hand over: {rows}. Totals: {totals}.',
  'announce.bidelMatchWon': 'Match over. {name} won with {value}. Totals: {totals}.',
  'announce.bidelDrawn': 'Match over. The match is drawn. Totals: {totals}.',

  'summary.title': 'Hand complete',
  'summary.tricks': 'Tricks',
  'summary.points': 'Points',
  'summary.nextHakem': 'Next hakem',
  'summary.shelem.cardPoints': 'Card points',
  'summary.shelem.trickPoints': 'Trick points',
  'summary.shelem.score': 'Hand score',
  'summary.shelem.bid': 'Bid',
  'summary.shelem.made': 'Made',
  'summary.shelem.failed': 'Failed',
  'summary.shelem.slam': 'Slam — all thirteen tricks',
  'summary.bidel.penalty': 'Points lost this hand',
  'summary.bidel.moon': '{name} took every penalty card — the others take {value}.',
  'summary.next': 'Next hand',

  'matchend.title': 'Match over',
  'matchend.won': 'You won the match',
  'matchend.lost': 'The opponents won',
  'matchend.bidelWon': '{name} won the match',
  'matchend.drawn': 'The match is drawn',
  'matchend.finalScore': 'Final score',
  'matchend.hand': 'Winning hand',
  'matchend.replay': 'Play again',
}

export type Dict = typeof en
export type Key = keyof Dict
