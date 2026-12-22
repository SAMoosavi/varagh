// Hokm's own strings (plan D6): `src/i18n/dict.ts` merges this into `DICTS` and `Key` is the
// merged set. `fa` is typed against `en`, so a key missing in either language fails `pnpm build`.
// Only copy that Hokm alone owns lives here; shell and shared vocabulary stays in `src/i18n/`.

export const en = {
  'game.hokm': 'Hokm',
  'score.kot': 'Kot',
  'score.hakemKoti': 'Hakem-koti',

  // Help (AC-40 to AC-44). Every rule sentence is traceable to research/card-games-rules.md.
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
  // AC-43 / AC-11: the researched vocabulary, spelled exactly as in the research table.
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

  'trump.title': 'Choose trump',
  'summary.points': 'Points',
  'summary.nextHakem': 'Next hakem',
  'announce.hand': 'Hand over: {ours} tricks to {theirs}. Match {ourScore} to {theirScore}.',
}

export const fa: Record<keyof typeof en, string> = {
  'game.hokm': 'حکم',
  'score.kot': 'کت',
  'score.hakemKoti': 'حکم‌کتی',

  // Help: same rules as en, Persian prose; numbers in Persian digits (AC-12).
  'help.hokm.title': 'حکم',
  'help.deal.title': 'پخش ورق و حاکم',
  'help.deal.body': 'حکم بازی چهارنفره است: دو تیم ثابت دو نفره که هم‌تیمی‌ها روبه‌روی هم می‌نشینند. با ۵۲ ورق بازی می‌شود؛ رتبه‌ها از ۲ تا آس است و آس بلندترین ورق. بازی خلاف جهت عقربه‌های ساعت پیش می‌رود. حاکم اول تصادفی انتخاب می‌شود و ورق‌ها را اول می‌گیرد. ۵۲ ورق در سه نوبت پخش می‌شود: ۵ ورق به هر بازیکن، بعد ۴ و بعد ۴.',
  'help.trump.title': 'اعلام حکم',
  'help.trump.body': 'حاکم پس از دیدن فقط ۵ ورق اول، رنگ حکم را اعلام می‌کند. پخش ورق برای این اعلام متوقف می‌شود و ۸ ورق باقی‌مانده بعد از آن پخش می‌شود.',
  'help.play.title': 'بازی یک دست',
  'help.play.body': 'حاکم اولین دست را شروع می‌کند. هر بازیکن اگر از رنگِ بازی‌شده ورق دارد باید همان رنگ را بازی کند؛ فقط بازیکنی که آن رنگ را ندارد می‌تواند هر ورقی بیندازد. بلندترین حکم دست را می‌برد؛ اگر حکمی بازی نشده باشد، بلندترین ورق از رنگِ شروع‌شده می‌برد. برندهٔ دست، دست بعد را شروع می‌کند.',
  'help.score.title': 'امتیازدهی',
  'help.score.body': 'هر دور ۱۳ دست است و به‌محض اینکه یک تیم ۷ دست ببرد تمام می‌شود. اگر تیم حاکم هر ۷ دست اول را ببرد و تیم مقابل هیچ دستی نبرد، «کت» است و ۲ امتیاز دارد؛ اگر تیم مقابل ۷ دست اول را ببرد، «حکم‌کتی» است و ۳ امتیاز برای آن تیم دارد. هر برد دیگر ۱ امتیاز دارد. تیمی که اول به ۷ امتیاز برسد برندهٔ مسابقه است.',
  'help.rotation.title': 'جابه‌جایی حاکم',
  'help.rotation.body': 'اگر تیم حاکم دست را ببرد، همان حاکم می‌ماند و همان پخش‌کننده دور بعد را پخش می‌کند. اگر تیم مقابل ببرد، نقش حاکم به نفر بعدی خلاف جهت عقربه‌های ساعت می‌رسد و حاکم قبلی ورق را پخش می‌کند.',
  'help.vocab.hakem': 'کسی که حکم را اعلام می‌کند؛ ورق‌ها را اول می‌گیرد و اولین دست را شروع می‌کند.',
  'help.vocab.hokm': 'رنگی که حاکم اعلام می‌کند؛ به آن «رنگ» هم می‌گویند.',
  'help.vocab.kot': 'بردن ۷ دست اول توسط تیم حاکم، بی‌آنکه تیم مقابل دستی ببرد؛ ۲ امتیاز.',
  'help.vocab.hokmKoti': 'کت علیه تیم حاکم؛ ۳ امتیاز دارد.',
  'help.vocab.hearts': 'رنگ دل.',
  'help.vocab.diamonds': 'رنگ خشت.',
  'help.vocab.spades': 'رنگ پیک.',
  'help.vocab.clubs': 'رنگ گشنیز؛ «خاج» هم گفته می‌شود.',
  'help.vocab.ace': 'آس، بلندترین ورق.',
  'help.vocab.king': 'شاه، بعد از آس.',
  'help.vocab.queen': 'بی‌بی، بعد از شاه.',
  'help.vocab.jack': 'سرباز، بعد از بی‌بی.',

  'trump.title': 'انتخاب حکم',
  'summary.points': 'امتیاز',
  'summary.nextHakem': 'حاکم بعدی',
  'announce.hand': 'دور تمام شد: {ours} دست به {theirs}. امتیاز بازی {ourScore} به {theirScore}.',
}
