// Shelem's own words (plan D6, AC-13): the registry lists this file, so the game's folder owns its
// strings in both languages and a removed entry takes them with it. `src/i18n` merges it into the
// one dictionary, so `t('auction.title')` still type-checks everywhere.
export const shelemEn = {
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

  'trump.unset': 'Trump not set',

  'announce.bid': '{name} bid {value}.',
  'announce.pass': '{name} passed.',
  'announce.contract':
    '{name} won the auction at {value} and discards four cards. Trump is not set until the first lead.',
  'announce.auctionTurn': 'Your turn to bid.',
  'announce.forced': 'Everyone passed: you must open at {value}.',
  'announce.discardDone': 'Discard done. Trump is not set until the first lead.',
  'announce.shelemMade': '{name} made the bid of {value}. Hand points {ours} to {theirs}.',
  'announce.shelemFailed': '{name} failed the bid of {value}. Hand points {ours} to {theirs}.',
  'announce.slam': 'Slam.',

  'summary.shelem.cardPoints': 'Card points',
  'summary.shelem.trickPoints': 'Trick points',
  'summary.shelem.score': 'Hand score',
  'summary.shelem.bid': 'Bid',
  'summary.shelem.made': 'Made',
  'summary.shelem.failed': 'Failed',
  'summary.shelem.slam': 'Slam — all thirteen tricks',

  'help.shelem.title': 'Shelem',
  'help.shelem.deal.title': 'Deal and card points',
  'help.shelem.deal.body': 'Shelem is also played by four players in two partnerships, with a 52-card deck, anticlockwise. Each player receives 12 cards in batches of 4, and 4 cards form the widow. Cards score: ace 10, ten 10, five 5, all others 0. Each trick is worth a further 5, so 165 points are in play.',
  'help.shelem.bidding.title': 'Bidding',
  'help.shelem.bidding.body': "The auction starts with the first seat and runs in fifths from 100 to 165. A pass is final for the hand; if the three seats before the last one have passed, the last seat must bid 100 and cannot pass. The highest bidder is the declarer: they take the four widow cards and discard four face down. That discard counts as the declarer team's first trick, card points included.",
  'help.shelem.score.title': 'Play and scoring',
  'help.shelem.score.body': 'The declarer leads, and the suit of the first card led becomes trump. Tricks follow the Hokm rules above: follow suit if able; the highest trump wins, otherwise the highest card of the suit led. Each side scores the card points of the tricks it won plus 5 per trick. A declarer team that reaches its bid scores exactly what it made — the bid is a floor, never a bonus. A team that fails scores nothing for the hand, and the opponents keep what they made. Taking all 13 tricks scores 330, the opponents 0. The match ends at 1200 points, fixed in this app; the doubled variant is not played here.',
  'help.vocab.haraj': 'The auction that sets the hand\'s contract: bids in fifths from 100 to 165, or a pass.',
  'help.vocab.zamin': 'The widow: the four cards left after the deal. The declarer takes them and discards four face down.',
  'help.vocab.declarer': 'The declarer: the highest bidder, whose team must reach the bid.',
  'help.vocab.pas': 'A final no-bid for the hand; when all four pass, the last seat must bid 100.',
  'help.vocab.result': "The contract's result: the declarer team reached its bid (made) or did not (failed).",
} as const

export type ShelemKey = keyof typeof shelemEn

export const shelemFa: Record<ShelemKey, string> = {
  'auction.title': 'حراج',
  'auction.turn': 'نوبت {name}',
  'auction.yourTurn': 'نوبت شما برای اعلام',
  'auction.best': 'بالاترین اعلام',
  'auction.noBid': 'هنوز اعلامی نشده',
  'auction.passed': 'گذشت',
  'auction.waiting': '—',
  'auction.pass': 'گذشت',
  'auction.forced': 'همه گذشتند — نفر آخر باید با ۱۰۰ شروع کند.',

  'discard.title': 'چهار ورق دور بریزید',
  'discard.count': '{count} از ۴ انتخاب شده',
  'discard.undo': 'واگرد',
  'discard.confirm': 'دور ریختن',

  'trump.unset': 'خال تعیین نشده',

  'announce.bid': '{name} {value} اعلام کرد.',
  'announce.pass': '{name} گذشت.',
  'announce.contract':
    '{name} با {value} برندهٔ حراج شد و چهار ورق دور می‌ریزد. خال تا اولین ورقِ بازی تعیین نمی‌شود.',
  'announce.auctionTurn': 'نوبت شما برای اعلام است.',
  'announce.forced': 'همه گذشتند: باید با {value} شروع کنید.',
  'announce.discardDone': 'دور ریختن انجام شد. خال تا اولین ورقِ بازی تعیین نمی‌شود.',
  'announce.shelemMade': '{name} با اعلام {value} دست را برد. امتیاز دست {ours} به {theirs}.',
  'announce.shelemFailed': '{name} با اعلام {value} دست را باخت. امتیاز دست {ours} به {theirs}.',
  'announce.slam': 'شلم.',

  'summary.shelem.cardPoints': 'امتیاز ورق‌ها',
  'summary.shelem.trickPoints': 'امتیاز دست‌ها',
  'summary.shelem.score': 'امتیاز این دست',
  'summary.shelem.bid': 'اعلام',
  'summary.shelem.made': 'رسید',
  'summary.shelem.failed': 'نرسید',
  'summary.shelem.slam': 'شلم — همهٔ سیزده دست',

  'help.shelem.title': 'شلم',
  'help.shelem.deal.title': 'پخش ورق و امتیاز ورق‌ها',
  'help.shelem.deal.body': 'شلم هم با ۵۲ ورق، چهار بازیکن در دو تیم دو نفره و خلاف جهت عقربه‌های ساعت بازی می‌شود. هر بازیکن ۱۲ ورق در دسته‌های ۴ تایی می‌گیرد و ۴ ورق به‌عنوان «زمین» کنار می‌ماند. امتیاز ورق‌ها: آس ۱۰، ده ۱۰، پنج ۵ و باقی ورق‌ها صفر. هر دست هم ۵ امتیاز دارد، پس در کل ۱۶۵ امتیاز در بازی است.',
  'help.shelem.bidding.title': 'حراج',
  'help.shelem.bidding.body': 'حراج از نفر اول شروع می‌شود و با مضارب ۵، از ۱۰۰ تا ۱۶۵ پیش می‌رود. پاس برای همان دور قطعی است؛ اگر هر سه نفر پیش از نفر آخر پاس بدهند، نفر آخر باید ۱۰۰ بگوید و نمی‌تواند پاس بدهد. بالاترین پیشنهاد اعلام‌کننده را مشخص می‌کند: او چهار ورق زمین را برمی‌دارد و چهار ورق را پشت‌رو کنار می‌گذارد. این ورق‌های کنارگذاشته اولین دست تیم اعلام‌کننده حساب می‌شوند، با امتیاز ورق‌هایشان.',
  'help.shelem.score.title': 'بازی و امتیازدهی',
  'help.shelem.score.body': 'اعلام‌کننده اولین دست را شروع می‌کند و رنگ اولین ورقِ بازی‌شده حکم می‌شود. بازی دست‌ها مثل حکم است: اگر همان رنگ را داری باید بازی کنی، بلندترین حکم می‌برد و در غیر این صورت بلندترین ورق از رنگِ شروع‌شده. هر طرف امتیاز ورق‌های دست‌های برده‌شده به‌علاوهٔ ۵ امتیاز برای هر دست را می‌گیرد. اگر تیم اعلام‌کننده به پیشنهادش برسد، دقیقاً همان امتیازی را که ساخته می‌گیرد؛ پیشنهاد کف است و پاداشی ندارد. اگر نرسد، برای آن دور صفر می‌گیرد و تیم مقابل همان امتیازی را که ساخته نگه می‌دارد. برداشتن هر ۱۳ دست ۳۳۰ امتیاز دارد و تیم مقابل صفر. مسابقه در ۱۲۰۰ امتیاز تمام می‌شود و این عدد در برنامه ثابت است؛ نسخهٔ دوبرابر اینجا بازی نمی‌شود.',
  'help.vocab.haraj': 'حراج: پیشنهادها در مضارب ۵ از ۱۰۰ تا ۱۶۵، یا پاس.',
  'help.vocab.zamin': 'زمین: چهار ورق کنارمانده پس از پخش. اعلام‌کننده آن‌ها را برمی‌دارد و چهار ورق را پشت‌رو کنار می‌گذارد.',
  'help.vocab.declarer': 'اعلام‌کننده: بالاترین پیشنهاددهنده که تیمش باید به پیشنهاد برسد.',
  'help.vocab.pas': 'پاس: انصراف قطعی از پیشنهاد در آن دور؛ اگر هر چهار نفر پاس بدهند، نفر آخر باید ۱۰۰ بگوید.',
  'help.vocab.result': 'نتیجهٔ قرارداد: تیم اعلام‌کننده به پیشنهادش رسید (رسید) یا نرسید (نرسید).',
}
