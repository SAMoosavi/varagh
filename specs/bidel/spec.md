# Bidel (بی‌دل) — v0.2.0 spec

Sourced from the Persian rules of بی‌دل / Black Lady / Hearts:
`fa.wikipedia.org/wiki/بی‌دل_(بازی)` and `gameboxonline.ir/how-to/bidel-he-game-rules`, both read
2026-12-14. Every rule below is quoted from one of them; the three places where the sources or this
app leave a choice are marked **[decision]** and are one constant, one branch or one exclusion each.
Everything else is the sources' rule, including the moon payout, which the article states.

## Goal

Varagh plays بی‌دل as a third game beside Hokm and Shelem: four players, each for themselves, no
teams and no trump, 52 cards, 13 each. You avoid penalty cards and win by having the fewest.

## Rules (as shipped)

- **Deal** — all 52 cards, 13 to each seat. No widow, no auction.
- **Passing** — before every hand each seat gives three cards to a partner in passing: hand 1 to the
  seat on the **right**, hand 2 to the **left**, hand 3 **across**, hand 4 **no pass**; then the
  cycle repeats (article, "قوانین بازی" 1). All four pass at once, blind of each other's choice.
- **Opening lead** — the holder of 2♣ (2 گشنیز) leads it. There is no dealer-dependent lead.
- **Follow suit** — a player holding the led suit must play it; otherwise any card.
- **First trick** — no heart and no Q♠ may be played to the first trick (article 4).
- **Hearts** — a heart may not be led until hearts are "broken", i.e. until a heart has been
  discarded on a trick led in another suit (article 3). Otherwise the led suit takes the trick.
- **Tricks** — the highest card of the led suit wins. No trump, no bonus for winning.
- **Score** — a heart costs its taker 1 point and Q♠ 13, subtracted from that seat's score. Everyone
  starts at 0, so a score is never above 0 (article's points, subtraction per the user's table,
  2026-12-15).
- **Shooting the moon** — one player taking all 13 hearts *and* Q♠ loses nothing for the hand and
  every other seat loses 26 (article, "همچنین اگر بازیگری بتواند همه برگ‌های منفی یک دست را جمع کند").
- **Match end** — the hand that takes any seat's score to −100 or below is scored, then the match
  ends. The score closest to 0 wins (article: 100/500; **[decision] 100**, one constant, read as the
  cost line that produces −100).
- **Tie** — equal lowest totals: the seat that took fewer penalty points in the final hand wins;
  still equal, the match is drawn and the end screen says so (**[decision]**; the article's own
  tie-break is "the highest diamond collected", which needs a per-suit tally nobody else uses).
- **Variant not played** — the 40-point scoring (A♥ = 11) and the "with trump" variant the article
  also describes are out of scope (**[decision]**, one exclusion) and say so in Help.

## Acceptance criteria

- **AC-1** The menu offers three games — Hokm, Shelem, Bidel — and remembers the last one played.
  Switching the picker leaves a live match of another game untouched.
- **AC-2** A Bidel match is 52 cards dealt 13/13/13/13, dealt from the match seed, and the same seed
  deals the same hands.
- **AC-3** Hand 1 passes right, 2 left, 3 across, 4 nothing, 5 right again; the pass target is shown
  in words and in a direction glyph.
- **AC-4** Every seat passes exactly three cards, all four at once; the exchange is atomic and the
  cards you receive are not the cards you gave.
- **AC-5** The player holding 2♣ leads the first trick and 2♣ is the only legal lead there.
- **AC-6** Follow-suit is enforced by the engine's `legal` list, never by the UI: with the led suit
  in hand, only that suit is offered.
- **AC-7** No heart and no Q♠ is legal on the first trick.
- **AC-8** A heart cannot be led until a heart has been played off-suit; once broken it can.
- **AC-9** The trick is won by the highest card of the led suit, whatever else was played.
- **AC-10** Each heart scores 1 and Q♠ scores 13 to the seat that takes the trick; a hand's four
  scores sum to 26 unless the moon was shot.
- **AC-11** Shooting the moon gives the shooter 0 and every other seat 26; the summary names the
  shooter and says so in words.
- **AC-12** Totals are per seat, cumulative and shown for all four seats at all times.
- **AC-13** The match ends after the hand in which a seat first reaches 100; the end screen names
  the winner (fewest) or a draw, and shows the four totals.
- **AC-14** Playing again deals a fresh match; the menu returns to the picker with the last game.
- **AC-15** Bots at easy/normal/hard pass legally, never break a rule, and differ measurably: over
  1000 deals hard beats normal and normal beats easy in mean rank at a table of four (see plan D6).
- **AC-16** Every Bidel phase is complete in en and fa: Persian digits in fa, Latin ranks on cards,
  RTL intact, and the ban on playing Q♠/hearts is stated in words, not only by dimming.
- **AC-17** Keyboard alone: pass three cards, play a whole hand, reach the end screen; focus moves
  into the passing panel and back to the hand.
- **AC-18** axe: zero WCAG 2.2 AA violations on passing, play, summary, pause and end screen, in
  both languages; every non-card control is at least 44×44.
- **AC-19** Help gains a Bidel section and its vocabulary (بی‌دل، بی‌بی پیک، دل شکستن، پاس، شلیک)
  with the words the board uses.
- **AC-20** `contract/fixture.json` pins Bidel end to end like the other two games: deal, a pass, a
  full first trick, a heart break and a summary.

## Out of scope for v0.2.0

- 3-player or 5-player Bidel; the 40-point and trump variants; online play; anything that needs a
  network. Device-only ACs (keep-awake, TalkBack, real-phone layout) are inherited from the shipped
  Hokm/Shelem work and re-checked in the same device pass, not re-specified here.

## Constraints

- One new sibling module `crates/hokm-engine/src/bidel/` over the frozen `core/`; one `Session`
  variant; one view. Hokm and Shelem rules, bots and copy do not move.
- No new dependency, no raster asset, no colour literal outside `src/styles/tokens.css`, no emoji.
- Version `0.2.0` in `package.json`, `src-tauri/tauri.conf.json` and the crates.
