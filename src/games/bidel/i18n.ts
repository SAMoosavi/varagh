// Bidel's own strings (plan D6): `src/i18n/dict.ts` merges this into `DICTS` and `Key` is the
// merged set. `fa` is typed against `en`, so a key missing in either language fails `pnpm build`.
// Only copy that Bidel alone owns lives here; shell and shared vocabulary stays in `src/i18n/`.
export const en = {
  'game.bidel': 'Bidel',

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

  // Bidel's number is a score that counts down from 0: the unit is spoken beside it.
  'seat.penalty': 'Score',
  // The two Bidel states the board says in words, never by dimming or colour alone (AC-7, AC-8).
  'bidel.ban': 'First trick: no hearts and no Queen of Spades.',
  'bidel.heartsBroken': 'Hearts broken',

  // Bidel (AC-19): the copy in specs/bidel/help-copy.md, pasted unchanged. The five vocabulary
  // meanings below are this task's own prose — the copy gives those terms only, no sense column.
  'help.vocab.bidel': 'This game: four players, each for themselves, no trump, and the fewest points lost wins.',
  'help.vocab.queenOfSpades': 'The one card worth 13 penalty points, to the seat that takes its trick.',
  'help.vocab.heartsBroken': 'A heart has gone on a trick led in another suit, so a heart may now be led.',
  'help.vocab.pass': "The three cards each seat gives to the same seat before a hand, blind of the others' choice.",
  'help.vocab.shootMoon': 'Taking all 26 penalty points: the shooter scores nothing for the hand and each opponent 26.',

  'help.bidel.title': 'Bidel',
  'help.bidel.deal.title': 'Deal and passing',
  'help.bidel.deal.body': "Bidel is played by four players, each for themselves, with a 52-card deck, anticlockwise: 13 cards each and no trump. Before a hand each player gives three cards away at once, blind of the others' choice — to the right on the first hand, to the left on the second, across the table on the third, and on the fourth hand nobody passes. The cycle then starts again.",
  'help.bidel.play.title': 'Play',
  'help.bidel.play.body': 'Whoever holds the two of clubs leads it, and that card is the only one that can be played to the first trick. Follow suit if you can. You may not play a heart or the queen of spades to the first trick, and you may not lead a heart until one has been played on a trick led in another suit — until hearts are broken. The highest card of the suit led wins the trick; there is no trump.',
  'help.bidel.score.title': 'Scoring',
  'help.bidel.score.body': 'Every heart you take costs you 1 point and the queen of spades costs 13, so 26 points are lost at the table each hand. Everyone starts the match at 0 and each hand takes its points away, so no score is ever above 0 and the aim is to lose as little as possible. Take all 26 yourself and you have shot the moon: you lose nothing for the hand and each opponent loses 26. The match ends after the hand in which anyone reaches −100; the score closest to 0 wins, and if two players are level the smaller loss in that last hand decides.',

  'announce.bidelTrick': '{seat} won the trick with {card}.',
  'announce.bidelHand': 'Hand over: {rows}. Totals: {totals}.',
  'announce.bidelMatchWon': 'Match over. {name} won with {value}. Totals: {totals}.',
  'announce.bidelDrawn': 'Match over. The match is drawn. Totals: {totals}.',

  'summary.bidel.penalty': 'Points lost this hand',
  'summary.bidel.moon': '{name} took every penalty card — the others take {value}.',

  'matchend.bidelWon': '{name} won the match',
  'matchend.drawn': 'The match is drawn',
}

export const fa: Record<keyof typeof en, string> = {
  'game.bidel': 'بی‌دل',

  'pass.title': 'سه ورق پاس بدهید',
  'pass.count': '{count} از ۳ انتخاب شده',
  'pass.undo': 'واگرد',
  'pass.confirm': 'پاس',
  'pass.direction': 'این دست {direction} پاس بدهید.',
  'pass.direction.right': 'به سمت راست',
  'pass.direction.left': 'به سمت چپ',
  'pass.direction.across': 'روبه‌رو',
  'pass.waiting': 'پاس داده شد. منتظر سه بازیکن دیگر.',

  'seat.penalty': 'امتیاز',
  'bidel.ban': 'دست اول: نه دل و نه بی‌بی پیک بازی نمی‌شود.',
  'bidel.heartsBroken': 'دل شکسته',

  // بی‌دل (AC-19): متن specs/bidel/help-copy.md، بدون تغییر. معنای پنج واژهٔ آخر نوشتهٔ همین کار است.
  'help.vocab.bidel': 'این بازی: چهار نفر، هر کس برای خودش، بی‌حکم؛ کسی برنده است که کمترین امتیاز منفی را داشته باشد.',
  'help.vocab.queenOfSpades': 'همان یک ورقی که ۱۳ امتیاز منفی دارد، برای کسی که دستش را ببرد.',
  'help.vocab.heartsBroken': 'دلی روی دستی با خال دیگر زمین گذاشته شده است، پس از آن می‌توان با دل شروع کرد.',
  'help.vocab.pass': 'سه ورقی که هر کس پیش از هر دست به همان نفر می‌دهد، بی‌آنکه انتخاب بقیه را ببیند.',
  'help.vocab.shootMoon': 'گرفتن همهٔ ۲۶ امتیاز منفی: شلیک‌کننده برای آن دست صفر می‌گیرد و هر سه نفر دیگر ۲۶.',

  'help.bidel.title': 'بی‌دل',
  'help.bidel.deal.title': 'پخش و پاس',
  'help.bidel.deal.body': 'بی‌دل را چهار نفر، هر کس برای خودش، با ۵۲ ورق و در جهت خلاف عقربه‌های ساعت بازی می‌کنند: به هر کس ۱۳ ورق می‌رسد و خالِ حکم وجود ندارد. پیش از هر دست، هر کس هم‌زمان سه ورق به دیگری می‌دهد و انتخاب بقیه را نمی‌بیند — در دست اول به سمت راست، در دست دوم به سمت چپ، در دست سوم رو‌به‌رو، و در دست چهارم هیچ‌کس پاس نمی‌دهد. بعد این چرخه از نو شروع می‌شود.',
  'help.bidel.play.title': 'بازی',
  'help.bidel.play.body': 'کسی که ۲ گشنیز دارد آن را زمین می‌گذارد، و در دست اول تنها همین ورق می‌تواند بازی شود. اگر خالِ زمین‌گذاشته‌شده را داری باید همان را بازی کنی. در دست اول نمی‌توانی دل یا بی‌بی پیک بازی کنی، و تا وقتی دلی روی دستی با خال دیگر زمین گذاشته نشده — یعنی تا وقتی دل نشکسته — نمی‌توانی با دل شروع کنی. دست را بلندترین ورقِ خالِ زمین‌گذاشته‌شده می‌برد؛ حکمی در کار نیست.',
  'help.bidel.score.title': 'امتیاز',
  'help.bidel.score.body': 'هر دلی که بگیری ۱ امتیاز و بی‌بی پیک ۱۳ امتیاز از تو کم می‌کند؛ پس در هر دست ۲۶ امتیاز روی میز از دست می‌رود. هر کس مسابقه را از صفر شروع می‌کند و هر دست امتیازش را کم می‌کند؛ هیچ امتیازی بالای صفر نمی‌رود و برنده کسی است که کمترین امتیاز را از دست بدهد. اگر هر ۲۶ امتیاز را خودت بگیری، شلیک کرده‌ای: برای آن دست چیزی از دست نمی‌دهی و هر سه نفر دیگر ۲۶ امتیاز از دست می‌دهند. مسابقه بعد از دستی تمام می‌شود که در آن امتیاز کسی به منفی ۱۰۰ برسد؛ امتیازی که به صفر نزدیک‌تر است برنده می‌شود و اگر دو نفر برابر باشند، کسی که در همان دست آخر کمتر از دست داده برنده است.',

  'announce.bidelTrick': '{seat} دست را با {card} برد.',
  'announce.bidelHand': 'دور تمام شد: {rows}. مجموع: {totals}.',
  'announce.bidelMatchWon': 'بازی تمام شد. {name} با {value} برد. مجموع: {totals}.',
  'announce.bidelDrawn': 'بازی تمام شد. مسابقه مساوی شد. مجموع: {totals}.',

  'summary.bidel.penalty': 'امتیاز از دست‌رفته در این دست',
  'summary.bidel.moon': '{name} همهٔ ورق‌های جریمه را برد — بقیه {value} می‌گیرند.',

  'matchend.bidelWon': '{name} برندهٔ مسابقه شد',
  'matchend.drawn': 'مسابقه مساوی شد',
}
