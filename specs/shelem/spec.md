# shelem

**Status:** Gate 1 spec. v1 = playable Shelem added to the shipped Hokm v1, on branch
`feat/shelem`. Every requirement below is tagged `[v1]`.

**Rules source of truth:** the app's own Help section for Shelem, in en and fa, which follows
`research/card-games-rules.md` §Shelem. No rule here contradicts either; every ambiguity is
resolved in the decision log (A-n) and nothing is invented silently.

---

## 0. Gate 1 decisions (confirmed by the user, 2026-12-14)

Each of these changes scope or feel, so each was asked and answered before planning. The ACs below
already assume these answers; the decision log in §6 records the rule each one settles.

| # | Question | Answer |
|---|---|---|
| 1 | All four pass | **Force the last seat to bid 100.** The fourth seat to act may not pass when nobody has bid; it opens the auction at the minimum. No redeal, no dead hand. |
| 2 | A failed bid | **Declarer scores 0 for the hand**; opponents always score what they made. Totals never go negative. |
| 3 | Difficulty and bidding | **Both.** Easy, normal and hard bid differently as well as playing differently; the strength ladder is measured per hand over bidding *and* play (see AC-30). |
| 4 | The face-down discard | **Never revealed**, including after the hand. The summary reports only the points it was worth. |
| 5 | Hand summary depth | **Full breakdown**: tricks, card points, trick points, hand score, the bid, and made/failed for both teams. |

---

## 1. Goal and problem `[v1]`

Varagh ships Hokm; Shelem exists only as Help text marked "coming soon", so an Iranian player who
opens the app for Shelem finds a rules page and no game. **Goal:** a phone player picks Shelem from
the same menu and plays a complete match to 1200 against three bots — dealing, a real auction, the
widow exchange, trump by first lead, trick play and Shelem scoring — on the same table, with the same
language switch, accessibility bar and offline behaviour the Hokm release already meets, and Hokm
still working exactly as it does today.

## 2. User stories `[v1]`

- **US-1** As a Shelem player, I open the app, pick Shelem, and start a match without reading
  anything outside the app; the rules I need are in Help in my own language.
- **US-2** As a player in the auction, I always know whose turn it is, what the best bid is, and
  which bids I may make, and I can never make an illegal bid.
- **US-3** As the declarer, I see the widow, choose my four discards knowingly, and understand that
  those four cards are already my first trick.
- **US-4** As a player in the hand, I can see the bid I must make, my team's tricks, the trump and
  the score, and I can never play an illegal card.
- **US-5** As a player who prefers Hokm, nothing about my Hokm game, its score, its difficulty or its
  language changes.
- **US-6** As a keyboard or screen-reader user, I can bid, discard and play a full Shelem match, and
  every phase tells me what just happened.
- **US-7** As a Persian-speaking player, the auction, the discard and the summary are Persian, RTL
  and use Persian digits, like the rest of the app.
- **US-8** As a player who finishes a match, I can start a fresh one or go back to the menu.

---

## 3. Acceptance criteria

Each AC is binary. "Pass" states exactly how a human or a test decides yes. All are `[v1]`.

### A. Game selection, and Hokm stays intact

- **AC-1** The main menu offers both games in one two-option control beside difficulty (Hokm /
  Shelem), each labelled in the active language, each reachable by tap and by keyboard, and the
  game played most recently is marked. First launch marks Hokm. **Pass:** fresh install → Hokm
  marked; play a Shelem match; relaunch → Shelem marked; reach both options with Tab and Enter.
- **AC-2** Hokm does not regress: the existing Hokm rule, bot, contract and end-to-end gates still
  pass unchanged, and a full 7-point Hokm match is still playable by hand. **Pass:** run the Hokm
  suites (green) and play one full Hokm match; nothing in its rules, scoring or rotation differs.
- **AC-3** A Shelem match plays on the same board: same table, seats, cards, header, pause sheet,
  Help entry, difficulty control and language control. Only the phase content changes. **Pass:**
  put the two boards side by side and compare; there is one visual language, not two.
- **AC-4** With a live match of either game, the menu's primary action is Resume and returns to that
  match; changing the game choice never discards it; New match starts the selected game from zero.
  **Pass:** start Shelem, menu, switch the choice to Hokm, Resume → the Shelem board exactly as it
  was; New match → a fresh Hokm match.

### B. Deal and widow

- **AC-5** A Shelem hand deals all 52 cards: 12 to each seat in three visible batches of 4, and 4 set
  aside as the widow, in anticlockwise order from the dealer. No card is duplicated or missing at any
  moment. **Pass:** watch the deal and count per seat plus widow; 52 distinct throughout, and the
  engine test asserts the same per seeded deal.
- **AC-6** The widow is face down and its contents are never visible to the player before the hand
  ends, in any phase, through any surface: the board, the pause sheet or the accessibility tree.
  **Pass:** play a hand as and against the declarer and inspect both the screen and the AT tree; no
  widow card is identifiable.
- **AC-7** After the widow pickup the declarer holds 16 cards; all 16 are visible and individually
  selectable, with the shipped hand-rail floor (≥ 24 px exposed strip, last card fully exposed); a
  single row cannot meet that floor in 360 px, so the 16 are laid out as two fully exposed rows of
  eight. The hand returns to 12 after the discard. The exchange causes no layout shift beyond the shipped
  bounded panel movement. **Pass:** measure the rendered rects at 16 and at 12 cards on the smallest
  device profile; a trick's CLS stays ≤ 0.01.

### C. Bidding

- **AC-8** Bidding is a distinct phase before any card is played, and it starts with the first seat
  in anticlockwise order. Throughout the auction the board shows whose turn it is, the current
  highest bid and who holds it, and every seat's action (a value or pass). **Pass:** watch a full
  auction; the turn indicator advances anticlockwise and the best bid and holder are readable at
  every step.
- **AC-9** The legal actions for any seat are exactly {pass} and multiples of 5 strictly above the
  current best (from 100 when there is none) up to 165 — except that pass is unavailable to the seat
  whose pass would leave the hand with no bidder (three passes and no bid before it). That seat's
  legal actions are the raises only, from 100. Anything else is unavailable and is refused by the
  engine. **Pass:** the engine tests refuse 95, 99, 101, 166, a repeat of the best bid, a bid after
  passing, and a fourth pass with no bid; the UI offers exactly the legal set, including the forced
  minimum bid.
- **AC-10** A pass is final for the hand: that seat is visibly out of the auction, is never asked
  again, and its pass is shown for the rest of the hand — including the seat that passed before the
  minimum bid was forced. **Pass:** pass first and watch the auction run its course among the other
  three; the control never returns to you.
- **AC-11** The auction ends when three seats have passed, or immediately when 165 is bid; the
  remaining bidder is the declarer, named and marked on the board for the whole hand. **Pass:** three
  scripted auctions (plain, jump to 165, and one where the last seat wins uncontested) end with the
  correct declarer.
- **AC-12** If the first three seats pass with no bid, the last seat cannot pass: the board says so
  in one short line, Pass is disabled with an explanation, the minimum bid (100) is offered and
  focused, and the hand proceeds with that seat as declarer. The auction never ends without a
  declarer. **Pass:** a seeded scenario where three seats pass; observe the line, the disabled Pass
  with its accessible name/description, the focused 100, the announcement, and a declarer named
  without a redeal.
- **AC-13** The auction never stalls: while it is the human's turn at least one legal action exists,
  no seat that has passed is ever waited on, and every automated auction reaches a declarer. **Pass:** finish auctions as first, middle and last bidder; the seeded simulation reports
  zero auctions without an outcome.
- **AC-14** The bid controls are operable and announced: focus moves to them when the human's turn
  starts, each option is a ≥ 44×44 target with an accessible name ("Bid 120", "Pass"), the new
  highest bid is announced when it changes, and a keyboard-only user can complete an auction.
  **Pass:** keyboard-only auction plus a VoiceOver/TalkBack run; every option announces its value.
- **AC-15** The auction fits a 360×640 phone without scrolling or a number pad: the human picks a bid
  with one tap from the legal values, and the 12 hand cards, the score and the four seats stay
  visible. **Pass:** on the smallest device profile, complete an auction without scrolling and
  without opening any input overlay.

### D. Widow exchange, discard, trump

- **AC-16** The declarer must discard exactly 4 of the 16 cards, face down: confirm is unavailable at
  3 or 5 selections, an undo works before confirm, and after confirm the hand shows 12 cards and no
  discarded card is ever seen again. **Pass:** as declarer try 3 and 5 selections, then 4; confirm;
  inspect the hand and the board afterwards.
- **AC-17** The 4 discarded cards score exactly as a won trick — 5 trick points plus the card points
  of the 4 cards — so the declarer team holds 1 trick and those points before the first card is
  played, visibly. **Pass:** a unit test with a known discard (A, A, 5, 2 → 5 + 25 = 30), and the
  declarer's trick count reads 1 on the board before the lead.
- **AC-18** Trump is unset until the declarer's first card: the header states "trump not set" with
  text and a shape, not colour alone; the suit of that first led card then becomes trump and stays
  named for the hand. **Pass:** as declarer, inspect the header before and after the first lead.
- **AC-19** When a bot is declarer, the pickup, the discard and the first lead happen automatically
  at bot pacing, and no discarded card is ever visible. **Pass:** watch a bot-declared hand; the
  exchange completes itself and nothing face down is exposed.

### E. Play and scoring

- **AC-20** Trick play is the shipped Hokm rule set: follow the led suit when able, otherwise any
  card; the highest trump wins if any trump was played, else the highest card of the led suit; the
  winner leads next; played cards hold ≥ 600 ms before clearing, and are instant under reduce-motion.
  **Pass:** the shared rule tests for the four cases (trump present, absent, void, led-suit high) plus
  one visible trick of each kind; the hold is measured as it is for Hokm.
- **AC-21** Card points are exactly A = 10, 10 = 10, 5 = 5, all others 0, and each trick adds 5. A
  hand's two scores never exceed 165 and equal exactly 165 whenever the declarer makes its bid, with
  one exception: a slam hand sums to 330. **Pass:** the engine test asserts both facts over seeded
  complete hands; one scripted hand of each kind is played.
- **AC-22** Declarer scoring: if the declarer team made at least its bid it scores what it made (the
  bid is a floor, never a bonus); if it made less than its bid it scores 0 for the hand; the
  opponents always score exactly what they made. **Pass:** three scripted hands (made above the bid,
  made exactly the bid, made below it) each produce the stated totals.
- **AC-23** A slam — the declarer winning all 13 tricks (the discard plus all 12 played) — scores 330
  for the declarer and 0 for the opponents. **Pass:** a scripted hand taking every trick; the
  scoreboard gains exactly 330 and the summary names the slam.
- **AC-24** During the hand the player can always judge the contract: the header shows the declarer,
  the bid, and both teams' running trick counts, in addition to the match score. **Pass:** compare the
  header at 0 tricks and late in a hand; the bid and the declarer are on screen at all times.
- **AC-25** The hand summary reports, for both teams, tricks, card points, trick points and the hand
  score, plus the bid, the declarer, and a made/failed line for the contract (the opponents have no
  bid to fail, so their row reports what they made); the numbers on screen add up to the change in
  the scoreboard. **Pass:** read the summary after a made bid and after a failed bid; add
  the rows and compare with the totals.

### F. Match end and rematch

- **AC-26** A match starts 0–0 and ends at the end of the hand in which a team reaches the target;
  the end screen names the winner, shows both totals, and offers Play again and Menu. If a hand
  pushes both teams over the target, the higher total wins; if the totals are exactly equal, the
  higher award of the final hand decides. **Pass:** play to the target (a test
  build with a small target), and a unit test for the both-over case; no further hand starts.
- **AC-27** The Shelem target is one named constant, 1200, independent of Hokm's 7 (a test hook may
  override it, the app exposes no setting);
  changing only that value to 100 produces a 100-point match that ends correctly. **Pass:** change the
  value alone, play one short match, revert; Hokm's target is unaffected.
- **AC-28** Play again deals a fresh 0–0 match with a new shuffle; Menu returns to the main menu with
  no live match and no resume offered. **Pass:** after a match, exercise both actions and check the
  menu state.

### G. Bots: they bid and they play

- **AC-29** No bot ever bids illegally, plays an illegally selected card, stalls an auction or
  deadlocks a trick: a seeded simulation of ≥ 1000 Shelem deals per level reports zero of each.
  **Pass:** run the documented simulation command; the counters are zero at easy, normal and hard.
- **AC-30** The three levels differ measurably, on the whole game: the seeded pairings print per-hand
  team win rate with 95% CIs, plus each level's declarer made-rate and mean bid; normal beats easy
  ≥ 60%, hard beats normal ≥ 54%, hard beats easy ≥ 65%, and every CI excludes 50%. **Pass:** run
  the command and read the table; thresholds met, and the bidding columns show the levels bid
  differently.
- **AC-31** Bots never use hidden information: a bot's bid and play see only its own hand, the
  auction so far, the public played cards, its team's tricks and the fact of the discard — never the
  widow, another seat's hand or the discarded cards. **Pass:** engine review of the policy input plus
  an assertion in the simulation harness.
- **AC-32** Every bot bid and every bot card lands between 350 ms and 1.5 s after the previous action,
  and the human's turn is never skipped or double-advanced. **Pass:** time ten consecutive bot bids
  and plays on a device and in the preview.
- **AC-33** Simulation determinism: the same seed and level pairing produce byte-identical output
  (deal hash and action log). **Pass:** run twice and diff.

### H. Platform behaviour

- **AC-34** A complete Shelem match plays with the device in airplane mode, from launch to match end,
  with no failure and no outbound request. **Pass:** full match in airplane mode on a device; no
  network permission in the shipped manifest.
- **AC-35** The screen stays awake for the whole of a live Shelem hand, including a long auction and
  the widow exchange, and the wakelock is released on match end, on return to the menu and on
  backgrounding, exactly as for Hokm. **Pass:** set a 15 s screen timeout, run an auction and a hand
  untouched for five minutes, then leave to the menu and let it sleep.
- **AC-36** Every Shelem phase is legible on a 360×640 dp phone with no scrolling during play: four
  seats, hand, trick area, auction or summary panel, and score all fit. **Pass:** on the smallest
  supported device profile, visit the auction, the 16-card exchange, play, the summary and the end
  screen; nothing clipped, nothing scrolls to play a card.

### I. Language, RTL, accessibility

- **AC-37** Every new string exists in both dictionaries with key parity enforced by the build check,
  a runtime switch changes all of them within 1 s (including mid-auction from the pause sheet and
  without leaving the match), and RTL mirrors the auction, discard and summary panels while card
  faces, the trick pile and the score island do not. **Pass:** the parity check is green and the same
  auction and summary are screenshotted in en and fa; switch mid-auction and resume the same auction.
- **AC-38** Persian digits are used for all new numbers in the fa UI — bid values, 165, trick counts,
  match totals, summary points — while card ranks stay Latin and the match score remains a
  bidi-isolated "۳ – ۱" island. **Pass:** compare the auction, summary and header in both locales.
- **AC-39** Automated accessibility checks report 0 violations on every Shelem phase (auction, widow
  exchange, play, hand summary, match end) in both languages, with no rule disabled beyond the
  shipped card-button exception. **Pass:** run the axe gate over each phase in en and fa.
- **AC-40** Every new phase is operable without a pointer: bid, pass, select four discards, confirm,
  play cards, and leave the summary using the keyboard alone, with the shipped focus-ring, 44 px
  targets and modal behaviour (focus trapped in the pause sheet, board inert while it is open).
  **Pass:** a keyboard-only Shelem match from deal to match end, pausing and resuming included.
- **AC-41** Phase changes are announced to assistive tech: whose turn in the auction, the new highest
  bid, the forced minimum bid when three seats have passed, the declarer and the bid, "trump not
  set" then "trump is X", the discard confirmed, and the hand result (made or failed). No
  announcement reveals a hidden card. **Pass:** VoiceOver/TalkBack through an auction, the forced
  bid, a discard and a failed hand; no hidden card named.
- **AC-42** Nothing new encodes meaning by colour alone: the declarer, the current bid holder, passed
  seats, "trump not set", and the made/failed line each carry text or a shape. **Pass:** grayscale
  screenshots of the auction, header, summary and end screen.

### J. Help

- **AC-43** Help's Shelem section is no longer marked "coming soon" and reads as the rules of a game
  the app plays, in both languages, consistent with the shipped behaviour. **Pass:** read the section
  in en and fa; the badge is gone in both.
- **AC-44** Help's Shelem scoring describes what the app does: the bid as a floor, a failed bid
  scoring 0, the discard counting as the first trick with its points, the 330 slam, the forced
  minimum bid when everyone before the last seat passes, and the target of 1200 as this app's fixed
  value (no in-app setting); the doubled variant is either absent or explicitly labelled as not
  played in this app. **Pass:** checklist against the scoring ACs above, section by section, in both
  languages.
- **AC-45** The vocabulary table covers the Shelem terms the new UI actually uses (at least:
  حراج bidding, زمین widow, اعلام‌کننده declarer, پاس pass, and the made/failed wording) in both
  languages, matching the words on screen. **Pass:** each new user-facing term is found in the table
  with the same translation the UI uses.

---

## 4. Out of scope

Named and dropped; none may leak into this release.

| Item | Where it went |
|---|---|
| Doubling a failed bid when it is also below the opponents (the "common variant") | Dropped for v1 (AC-44 says so in Help); revisit only if the user asks |
| Bid-doubled slam (bid × 2 instead of 330) | Dropped; 330 is the only slam award |
| The 5-card hand / different deck variants | `[never]` v1 |
| Nares, Ace-Nares, Sarres and other Shelem optional modes | `[future]`, Help may mention them as variants only if AC-44 stays true |
| Passing the widow (any variant where the widow moves) | `[never]` v1 |
| A player-visible match-target setting (700 / 1200 / hands) | `[never]` v1 — one constant at 1200 (AC-27) |
| Any change to Hokm rules, scoring, rotation, bots or Help Hokm prose | Not in this release; AC-2 is the guard |
| Mid-match save/resume, including a Shelem match | `[never]`, same decision as Hokm |
| Separate difficulty or language settings per game | `[never]` v1 — the shipped settings are shared |
| Tutorial, hints, a "what should I bid" helper | `[never]` v1 — Help only |
| Sound, themes, stats, leaderboards, online play, accounts | `[never]`, unchanged from the Hokm spec |
| iOS build, web build for users | `[future]` / dev preview only, unchanged |

---

## 5. Constraints

- **Stack (fixed, unchanged):** React + TypeScript (Vite) frontend, Tauri v2 shell, Rust engine in
  the existing engine crate. Shelem rules, bidding, deal, widow, scoring and bots live in Rust; the
  React layer stays presentational and holds no game rules.
- **Shared core, new module:** Shelem is a module beside the shipped Hokm module and reuses the
  trick-taking core (deck, seats, follow-suit, trick resolution, turn order) as the Hokm spec's
  Shelem-proofing constraint required. Editing the core is allowed only where Hokm's behaviour is
  provably unchanged (AC-2).
- **IPC:** typed Tauri commands and typed TS contracts, as shipped; no untyped payloads.
- **TypeScript `strict`, `any` forbidden, lint and build green; Rust `clippy` clean and `cargo test`
  green; no `.unwrap()` on request paths per `agent/development-policy.md`.**
- **No new runtime dependency** without a one-line justification in the step report; no UI kit, no
  animation library, no HTTP client, no state library.
- **Offline and private:** zero network at runtime; all assets bundled.
- **Visuals:** tokens only, no hex/px literals in components, inline SVG only, no raster card art, no
  emoji, one classic casino theme, portrait lock, `specs/varagh/design-brief.md` remains binding and
  must not be contradicted. A bid panel, a discard state and a summary are new surfaces: they use the
  shipped sheet and panel patterns, not a new visual language.
- **i18n:** every user-facing string in both dictionaries from day one; RTL through logical
  properties and the page `dir`; Persian digits in fa for UI numbers, Latin digits on cards.
- **Accessibility:** the shipped bar applies unchanged — 44 px targets (hand rail's measured
  exception), 4.5:1 / 3:1 contrast, keyboard operation, live-region announcements, axe 0, no meaning
  by colour alone.
- **Keep-awake, pacing, reduce-motion, rendering and offline behaviour are inherited, not redesigned.**
- **Rules:** the app's Help text and `research/card-games-rules.md` are authoritative; any deviation
  must be added to the decision log here, not made quietly.
- **Repo hygiene** per `agent/AGENT.md`: step docs in `agent/NN-step-<slug>/`, reports in
  `reports/NN-<slug>.md`, no stray markdown in the project root.

---

## 6. Assumptions (A-n)

Defaults chosen here so the architect does not invent them. A4, A6, A9 and A10 are the Gate-1
answers recorded in §0.

| # | Assumption | Why |
|---|---|---|
| A1 | Match target 1200, one named constant, no in-app setting | User-set default; mirrors the Hokm constant pattern |
| A2 | First hand's dealer is a random seat; the deal rotates one seat anticlockwise per hand; bidding starts with the seat after the dealer in play order | Mirrors Hokm's random first hâkem; every seat deals once per four hands |
| A3 | The only turn options are a legal raise or a pass; the auction ends at three passes or on a 165 bid | Makes "pass is final" and "highest bidder" unambiguous |
| A4 | A fourth pass with no bid is illegal: the last seat must open at 100 (user's Gate 1 choice, 2026-12-14) | Guarantees a declarer every hand; no redeal screen, no dead hand |
| A5 | The declarer discards 4 of the 16 face down; the discard scores 5 + its own card points as the team's first trick | "Points included" in the research; keeps 165 in play |
| A6 ⚑ | Declarer: max(made, bid) when made ≥ bid, otherwise 0; opponents always score made | Bid as floor; "failing loses the bid" read as scoring nothing |
| A7 | Slam (all 13 including the discard) = 330 to the declarer, 0 to the opponents | Help and research text; base variant only |
| A8 | Trump is unset until the first led card; that suit is trump for the hand | Help text; there is no trump-choice screen in Shelem |
| A9 ⚑ | Bots bid at every level, and difficulty tunes bidding as well as card play | Otherwise easy and hard bid identically and the ladder is only half a game |
| A10 ⚑ | The discard is never shown face up, including after the hand | Face down is the rule; a reveal is extra surface |
| A11 | Language and difficulty are the shipped shared settings; no per-game storage | Smallest change; no new keys to migrate |
| A12 | One live match at a time across both games; the menu resumes it, New match replaces it | Reuses the shipped pause/menu semantics, no save file |
| A13 | 600 ms trick hold (740 ms on the clock), 350 ms–1.5 s bot pacing, wakelock, reduce-motion, offline, portrait lock, one theme: all inherited unchanged | Shipped and verified for Hokm; re-deciding them would fork the product |
| A14 | Seats and team labelling are the shipped anonymous ones ("You", "Partner", opponents as names, not directions) | Existing board, RTL-safe |
| A15 | The bidding UI is a tap grid of the legal values plus Pass; no free text, no stepper dialog | One-tap rule from the design brief; fits 360 px (AC-15) |
| A16 | The slam is labelled in both languages on the summary, like kot in Hokm | Visible rule, visible name |
| A17 | Bots' bidding uses the same public information as their play, plus their own hand | Fairness (AC-31) and no hidden-state leaks in the contract |

---

## 7. Backlog draft

Task candidates for the architect to formalize into `tasks.md` (the architect is the sole writer
there). Each is one session and independently readable; dependency order.

1. **Shelem rules module in the engine.** Deal 12+widow, bid validation and the auction state machine
   (including the forced opening bid), widow exchange and 4-card discard validation, trump from the
   first led card, hand scoring with the bid floor, the slam and the match total. Unit tests for every
   rule; no UI. Covers AC-5, 9 (engine half), 10–13 (engine half), 16 (rules), 17 (scoring), 20
   (shared core), 21, 22, 23, 26 (unit half).
2. **Typed IPC contract and game selection.** Extend the engine API and the typed contract for the
   Shelem phases; add the menu game control, the last-played marking, and the Resume/New match
   semantics across games. Hokm untouched. Covers AC-1, 2, 3, 4.
3. **Bidding screen and session wiring.** Auction panel with the legal bid grid and Pass, turn
   indicator, best bid and holder, passed seats, declarer marking, announcement of turns and bids; a
   match playable from deal to the declarer's widow pickup. Covers AC-8–15.
4. **Widow exchange, discard and trump state.** The 16-card hand selection with exactly four and
   undo, the discard as the declarer's first trick shown on the board, the "trump not set" header
   state and the trump pill after the first lead, and the bot-declared exchange. Covers AC-6, 7, 16,
   17 (UI), 18, 19.
5. **Play header, hand summary, match end.** Declarer/bid/trick header, breakdown summary with
   made/failed and slam labels, match end and rematch, the 1200 constant. Covers AC-24–28.
6. **Bots that bid and play.** Bidding policy and three levels on top of the shipped bot ladder,
   seeded Shelem simulation with win rate, made-rate and mean bid, determinism, no-illegal and
   no-stall counters, pacing. Covers AC-29–33.
7. **Language, RTL and accessibility for the new phases.** New strings in both dictionaries, digits,
   live-region copy, keyboard and AT paths, axe on each phase, grayscale meaning check. Covers
   AC-37–42.
8. **Help rewrite.** Shelem section without "coming soon", scoring aligned to behaviour, vocabulary
   additions, both languages. Covers AC-43–45.
9. **Platform verification and packaging.** Offline and keep-awake on the Shelem table, 360×640 board
   audit across phases, release build and device UAT script. Covers AC-34, 35, 36.

---

## Decision log

- 2026-12-14 Created for branch `feat/shelem`. Playable Shelem on the shipped Hokm base: same board,
  same settings, same a11y bar, same offline and wakelock behaviour. Rules taken from the shipped
  Help text and `research/card-games-rules.md`; the five Gate-1 questions are in §0, defaults in
  A-n. Out of scope: doubling, the bid-doubled slam, variant modes, widow-passing, a player-facing
  target setting, and any change to Hokm (AC-2 guards it).
