// Pasur's own strings (plan D6): `src/i18n/dict.ts` merges this into `DICTS` and `Key` is the
// merged set. `fa` is typed against `en`, so a key missing in either language fails `pnpm build`.
export const en = {
  'game.pasur': 'Pasur',

  'pasur.opponent': 'Opponent',
  'pasur.opponentTurn': 'Opponent is playing',
  'pasur.cards': 'Cards',
  'pasur.pile': 'Pile',
  'pasur.surs': 'Surs',
  'pasur.deck': 'Deck',
  'pasur.score': 'Score',
  'pasur.target': 'Target',
  'pasur.deal': 'Deal',

  // The last action's public consequences, stated in words (never colour alone).
  'pasur.sur': '{name} cleared the table with {card} — sur.',
  'pasur.noSurJack': 'No sur: a jack cleared the table.',
  'pasur.noSurLast': 'No sur: the deck is empty, so the last wave does not score a sur.',
  'pasur.sweep': 'Table swept: {count} cards to {name}.',
  'pasur.dealt': 'Four new cards dealt.',

  // The capture picker when one card has more than one subset summing to eleven.
  'pasur.capture.title': 'Choose what {card} takes',
  'pasur.capture.cancel': 'Cancel',

  // Deal summary: the per-seat deal score and the running match totals.
  'pasur.summary.title': 'Deal complete',
  'pasur.summary.total': 'Deal points',
  'pasur.summary.match': 'Match total',
  'pasur.summary.clubs': 'Clubs majority',
  'pasur.summary.aces': 'Aces',
  'pasur.summary.jacks': 'Jacks',
  'pasur.summary.twoClubs': 'Two of clubs',
  'pasur.summary.tenDiamonds': 'Ten of diamonds',
  'pasur.summary.surs': 'Sur points',
  'pasur.nextDeal': 'Next deal',

  // End screen.
  'pasur.won': 'You won the match',
  'pasur.lost': 'The opponent won the match',
  'pasur.lastDeal': 'Last deal',

  // Spoken transitions (AC-48).
  'announce.pasurMatchWon': 'Match over: you won, {ours} to {theirs}.',
  'announce.pasurMatchLost': 'Match over: the opponent won, {theirs} to {ours}.',
  'announce.pasurDeal': 'Deal over: {ours} to {theirs}. Match: {ourTotal} to {theirTotal}.',
  'announce.pasurSur': '{name} cleared the table with {card} for a sur.',
  'announce.pasurNoSurJack': '{name} cleared the table with {card} — no sur from a jack.',
  'announce.pasurNoSurLast': '{name} cleared the table with {card} on the last wave — no sur.',
  'announce.pasurTake': '{name} played {card} and took {taken}.',
  'announce.pasurSweep': 'Table swept to {name}: {count} cards.',
  'announce.pasurDealt': 'Four new cards dealt.',

  // Help (AC-13, AC-19): the deal, the capture rules and the match scoring.
  'help.vocab.pasur':
    'This game: two players capture cards from the table; once either total reaches 62, the higher total wins.',
  'help.vocab.sur': 'A non-jack capture that clears the table while the deck still holds cards, worth 5 points.',
  'help.vocab.pile': 'The captured cards a player keeps; each deal is scored from them.',
  'help.vocab.eleven': 'The target sum: a number card takes table cards whose values add to 11 with it.',

  'help.pasur.title': 'Pasur',
  'help.pasur.deal.title': 'Deal',
  'help.pasur.deal.body': 'Pasur is played by two players with a 52-card deck. Each player receives four cards and four cards are dealt face up to the table. Any jack dealt to the table goes back to the bottom of the deck; the rest of the deck waits face down. Whenever both hands are empty, each player takes four more cards from the deck, five more times — six waves in all. The first player alternates every deal, and you lead the first deal.',
  'help.pasur.play.title': 'Play and capture',
  'help.pasur.play.body': 'On your turn play one card from your hand. Number cards take table cards whose values add to 11 with the card played — ace 1, two to ten face value. If you can take you must, and when more than one subset fits you choose the one to take. A jack takes every table card except queens and kings; a queen takes one queen; a king takes one king. A card with no capture is laid on the table instead. Captured cards go to your pile. If a capture leaves the table empty, that clear is a sur when the card is not a jack and the deck still holds cards.',
  'help.pasur.score.title': 'Scoring and the match',
  'help.pasur.score.body': 'Each deal is scored from the cards you captured: seven or more clubs score 7, the ten of diamonds 3, the two of clubs 2, and each ace and each jack 1. Each sur adds 5. A clear with a jack, or a clear on the last wave when the deck is empty, does not score a sur. At the end of a deal, cards left on the table go to the last player who captured; that sweep is not a sur. Scores add up from deal to deal. The match ends after a deal in which either player reaches 62 or more; the higher total wins, and level totals at 62 or more play another deal.',
}

export const fa: Record<keyof typeof en, string> = {
  'game.pasur': 'پاسور',

  'pasur.opponent': 'حریف',
  'pasur.opponentTurn': 'حریف بازی می‌کند',
  'pasur.cards': 'ورق‌ها',
  'pasur.pile': 'دسته',
  'pasur.surs': 'سورها',
  'pasur.deck': 'دستهٔ ورق',
  'pasur.score': 'امتیاز',
  'pasur.target': 'هدف',
  'pasur.deal': 'دست',

  'pasur.sur': '{name} با {card} میز را خالی کرد — سور.',
  'pasur.noSurJack': 'سور نیست: سرباز میز را خالی کرد.',
  'pasur.noSurLast': 'سور نیست: دستهٔ ورق خالی است، پس موج آخر سور ندارد.',
  'pasur.sweep': 'میز جارو شد: {count} ورق برای {name}.',
  'pasur.dealt': 'چهار ورق تازه پخش شد.',

  'pasur.capture.title': 'انتخاب کنید {card} چه بردارد',
  'pasur.capture.cancel': 'انصراف',

  'pasur.summary.title': 'پایان دست',
  'pasur.summary.total': 'امتیاز این دست',
  'pasur.summary.match': 'مجموع مسابقه',
  'pasur.summary.clubs': 'اکثریت گشنیز',
  'pasur.summary.aces': 'آس‌ها',
  'pasur.summary.jacks': 'سربازها',
  'pasur.summary.twoClubs': '۲ گشنیز',
  'pasur.summary.tenDiamonds': '۱۰ خشت',
  'pasur.summary.surs': 'امتیاز سور',
  'pasur.nextDeal': 'دست بعد',

  'pasur.won': 'برندهٔ مسابقه شدید',
  'pasur.lost': 'حریف برندهٔ مسابقه شد',
  'pasur.lastDeal': 'دست آخر',

  'announce.pasurMatchWon': 'بازی تمام شد: شما بردید، {ours} به {theirs}.',
  'announce.pasurMatchLost': 'بازی تمام شد: حریف برد، {theirs} به {ours}.',
  'announce.pasurDeal': 'دست تمام شد: {ours} به {theirs}. مسابقه: {ourTotal} به {theirTotal}.',
  'announce.pasurSur': '{name} با {card} میز را خالی کرد و سور زد.',
  'announce.pasurNoSurJack': '{name} با {card} میز را خالی کرد — سور نیست چون سرباز بود.',
  'announce.pasurNoSurLast': '{name} در موج آخر با {card} میز را خالی کرد — سور نیست.',
  'announce.pasurTake': '{name} {card} را بازی کرد و {taken} را برد.',
  'announce.pasurSweep': 'میز به {name} جارو شد: {count} ورق.',
  'announce.pasurDealt': 'چهار ورق تازه پخش شد.',

  'help.vocab.pasur': 'این بازی: دو بازیکن ورق‌های روی میز را برمی‌دارند؛ وقتی امتیاز یکی به ۶۲ رسید، امتیاز بیشتر برنده است.',
  'help.vocab.sur': 'خالی‌کردن میز با یک برداشت غیرسرباز وقتی هنوز ورق در دسته است — ۵ امتیاز دارد.',
  'help.vocab.pile': 'ورق‌های برداشته‌شدهٔ هر بازیکن که در پایان دست از رویشان امتیاز شمرده می‌شود.',
  'help.vocab.eleven': 'عدد هدف: ورق عددی ورق‌های روی میز را برمی‌دارد اگر ارزششان با آن به ۱۱ برسد.',

  'help.pasur.title': 'پاسور',
  'help.pasur.deal.title': 'پخش',
  'help.pasur.deal.body': 'پاسور را دو نفر با ۵۲ ورق بازی می‌کنند. هر بازیکن چهار ورق می‌گیرد و چهار ورق رو‌به‌رو روی میز گذاشته می‌شود. هر سربازی که برای میز رو شود به ته دستهٔ ورق برمی‌گردد و باقی ورق‌ها پشت‌رو می‌مانند. هر بار که دست هر دو نفر خالی شد، هر کدام چهار ورق تازه از دسته می‌گیرند — پنج بار دیگر — در کل شش موج. نفر اول هر دست عوض می‌شود و دست اول را شما شروع می‌کنید.',
  'help.pasur.play.title': 'بازی و برداشتن',
  'help.pasur.play.body': 'در نوبت خود یک ورق از دستت بازی می‌کنی. ورق‌های عددی ورق‌های روی میز را برمی‌دارند اگر ارزششان با ورق بازی‌شده به ۱۱ برسد — آس ۱ و دو تا ده به ارزش خودشان. اگر بتوانی برداشتن باید برداری، و اگر بیش از یک مجموعه جور باشد خودت یکی را انتخاب می‌کنی. سرباز هر ورق روی میز را جز بی‌بی و شاه برمی‌دارد؛ بی‌بی یک بی‌بی می‌برد و شاه یک شاه. ورقی که نمی‌تواند بردارد روی میز گذاشته می‌شود. ورق‌های برداشته‌شده به دستهٔ تو می‌روند. اگر برداشتن میز را خالی کند، این خالی‌کردن سور است، به شرط آنکه ورق سرباز نباشد و هنوز ورقی در دسته مانده باشد.',
  'help.pasur.score.title': 'امتیازدهی و مسابقه',
  'help.pasur.score.body': 'هر دست از روی ورق‌های برداشته‌شدهٔ هر بازیکن امتیاز می‌گیرد: هفت گشنیز یا بیشتر ۷ امتیاز، ده خشت ۳، دو گشنیز ۲، و هر آس و هر سرباز ۱ امتیاز. هر سور هم ۵ امتیاز دارد. خالی‌کردن میز با سرباز، یا خالی‌کردن آن در موج آخر که دستهٔ ورق خالی است، سور حساب نمی‌شود. در پایان دست، ورق‌های باقی‌مانده روی میز به آخرین بازیکنی که برداشته می‌رسد؛ این جارو سور نیست. امتیازها از دستی به دست دیگر جمع می‌شوند. مسابقه پس از دستی تمام می‌شود که در آن امتیاز یکی از بازیکنان به ۶۲ یا بیشتر برسد؛ امتیاز بیشتر برنده است و اگر امتیازها در ۶۲ یا بیشتر برابر باشند یک دست دیگر بازی می‌شود.',
}
