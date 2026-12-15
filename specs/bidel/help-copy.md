# Bidel — Help copy (for T8)

The Help screen's prose, written to the shipped register of `help.hokm.*` and `help.shelem.*`
(second person, short sentences, every number spelled out, no rule that the game does not play).
Three sections under one heading, the same shape Shelem uses: deal, play, scoring. A developer
pastes these strings into `src/i18n/en.ts` / `fa.ts` unchanged and adds the matching section to
`src/screens/Help.tsx` with the ids `help-bidel-{deal,play,score}`.

**en**

- `help.bidel.title` — Bidel
- `help.bidel.deal.title` — Deal and passing
- `help.bidel.deal.body` — Bidel is played by four players, each for themselves, with a 52-card
  deck, anticlockwise: 13 cards each and no trump. Before a hand each player gives three cards away
  at once, blind of the others' choice — to the right on the first hand, to the left on the second,
  across the table on the third, and on the fourth hand nobody passes. The cycle then starts again.
- `help.bidel.play.title` — Play
- `help.bidel.play.body` — Whoever holds the two of clubs leads it, and that card is the only one
  that can be played to the first trick. Follow suit if you can. You may not play a heart or the
  queen of spades to the first trick, and you may not lead a heart until one has been played on a
  trick led in another suit — until hearts are broken. The highest card of the suit led wins the
  trick; there is no trump.
- `help.bidel.score.title` — Scoring
- `help.bidel.score.body` — Every heart you take costs you 1 point and the queen of spades costs
  13, so 26 points are against the table each hand and the aim is the fewest. Take all 26 yourself
  and you have shot the moon: you score nothing for the hand and each opponent takes 26. The match
  ends after the hand in which anyone reaches 100; the fewest points wins, and if two players are
  level the lower score in that last hand decides.

**fa**

- `help.bidel.title` — بی‌دل
- `help.bidel.deal.title` — پخش و پاس
- `help.bidel.deal.body` — بی‌دل را چهار نفر، هر کس برای خودش، با ۵۲ ورق و در جهت خلاف عقربه‌های
  ساعت بازی می‌کنند: به هر کس ۱۳ ورق می‌رسد و خالِ حکم وجود ندارد. پیش از هر دست، هر کس هم‌زمان
  سه ورق به دیگری می‌دهد و انتخاب بقیه را نمی‌بیند — در دست اول به سمت راست، در دست دوم به سمت چپ،
  در دست سوم رو‌به‌رو، و در دست چهارم هیچ‌کس پاس نمی‌دهد. بعد این چرخه از نو شروع می‌شود.
- `help.bidel.play.title` — بازی
- `help.bidel.play.body` — کسی که ۲ گشنیز دارد آن را زمین می‌گذارد، و در دست اول تنها همین ورق
  می‌تواند بازی شود. اگر خالِ زمین‌گذاشته‌شده را داری باید همان را بازی کنی. در دست اول نمی‌توانی
  دل یا بی‌بی پیک بازی کنی، و تا وقتی دلی روی دستی با خال دیگر زمین گذاشته نشده — یعنی تا وقتی دل
  نشکسته — نمی‌توانی با دل شروع کنی. دست را بلندترین ورقِ خالِ زمین‌گذاشته‌شده می‌برد؛ حکمی در کار
  نیست.
- `help.bidel.score.title` — امتیاز
- `help.bidel.score.body` — هر دلی که بگیری ۱ امتیاز منفی و بی‌بی پیک ۱۳ امتیاز منفی دارد؛ پس در هر
  دست ۲۶ امتیاز منفی روی میز است و برنده کسی است که کمترین امتیاز را داشته باشد. اگر هر ۲۶ امتیاز
  را خودت بگیری، شلیک کرده‌ای: برای آن دست صفر می‌گیری و هر سه نفر دیگر ۲۶ می‌گیرند. مسابقه بعد از
  دستی تمام می‌شود که در آن امتیاز کسی به ۱۰۰ برسد؛ کمترین امتیاز برنده است و اگر دو نفر برابر
  باشند، امتیاز کمتر در همان دست آخر تعیین می‌کند.

**Vocabulary rows** (`help.vocabulary.*`, matching the words the board uses)

| key | en | fa |
|---|---|---|
| `bidel` | Bidel (بی‌دل) | بی‌دل |
| `queenOfSpades` | queen of spades | بی‌بی پیک |
| `heartsBroken` | hearts broken | دل شکستن |
| `pass` | pass | پاس |
| `shootMoon` | shoot the moon | شلیک |

Note for whoever writes the copy: the board says «حراج» for the Shelem auction and «پاس» for this
pass. Do not use «حراج» or «مزایده» for Bidel's exchange — it is a gift of three cards, not a bid.
