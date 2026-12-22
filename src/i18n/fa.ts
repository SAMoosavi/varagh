import type { Dict } from './en'

// Persian vocabulary follows research/card-games-rules.md exactly (AC-11).
export const fa: Dict = {
  'menu.play': 'بازی',
  'menu.help': 'راهنما',
  'menu.game': 'بازی',
  'menu.difficulty': 'سختی ربات',
  'menu.language': 'زبان',

  'game.shelem': 'شلم',

  'difficulty.easy': 'آسان',
  'difficulty.normal': 'معمولی',
  'difficulty.hard': 'سخت',

  'table.title': 'حکم',

  'seat.you': 'شما',
  'seat.partner': 'هم‌تیمی',
  'seat.opponentLeft': 'آرش',
  'seat.opponentRight': 'پریسا',
  'seat.yourTurn': 'نوبت شما',
  'seat.hakem': 'حاکم',

  'suit.hearts': 'دل',
  'suit.diamonds': 'خشت',
  'suit.spades': 'پیک',
  'suit.clubs': 'گشنیز',
  'rank.ace': 'آس',
  'rank.king': 'شاه',
  'rank.queen': 'بی‌بی',
  'rank.jack': 'سرباز',
  'card.name': '{rank} {suit}',

  'gallery.title': 'گالری ورق',
  'gallery.back': 'پشت ورق',
  'gallery.grayscale': 'سیاه‌وسفید',
  'gallery.hand': 'ورق‌های دست',

  // Help: same rules as en, Persian prose; numbers in Persian digits (AC-12).
  'help.title': 'راهنما',
  'help.back': 'بازگشت',
  'help.index': 'بخش‌ها',

  'help.vocab.title': 'واژه‌های ورق',
  'help.vocab.term': 'واژه',
  'help.vocab.meaning': 'معنی',

  'pause.title': 'مکث',
  'pause.resume': 'ادامه',
  'menu.back': 'منو',
  'menu.resume': 'ادامهٔ بازی',
  'menu.newMatch': 'بازی جدید',

  'match.pause': 'مکث',
  'match.hand': 'دور',
  'match.noMatch': 'بازی در جریان نیست.',
  'match.dealing': 'در حال پخش…',
  'match.error': 'آن حرکت پذیرفته نشد؛ دوباره تلاش کنید.',

  'announce.trump': 'حکم {suit} است.',
  'announce.yourTurn': 'نوبت شماست.',
  'announce.trick': '{seat} دست را برای {team} برد. دست‌ها: {tricks}.',
  'announce.teamYou': 'تیم شما',
  'announce.teamThem': 'تیم مقابل',
  'announce.matchWon': 'بازی تمام شد: شما بردید، {ours} به {theirs}.',
  'announce.matchLost': 'بازی تمام شد: تیم مقابل برد، {theirs} به {ours}.',

  'summary.title': 'پایان دور',
  'summary.tricks': 'دست‌ها',
  'summary.next': 'دور بعد',

  'matchend.title': 'پایان بازی',
  'matchend.won': 'برندهٔ مسابقه شدید',
  'matchend.lost': 'تیم مقابل برنده شد',
  'matchend.finalScore': 'امتیاز نهایی',
  'matchend.hand': 'دور آخر',
  'matchend.replay': 'بازی دوباره',
}
