# varagh

**Status:** Gate 1 spec. v1 = Hokm only. Every requirement below is tagged:
`[v1]` ships now · `[future]` Shelem release, must not be blocked by v1 · `[never]` decided against.

**Rules source of truth:** `research/card-games-rules.md` (primary sources cited there). No rule in
this app may contradict it; any deviation is logged in the decision log below.

---

## 1. Goal `[v1]`

A phone player can install **Varagh** on Android, learn Hokm from an in-app Help page written in
English or Persian, pick a bot difficulty, and play a complete 7-point Hokm match — dealing, calling
trump, following suit, trick resolution, kot scoring and hâkem rotation — against three bots on a
premium green-felt casino table, fully offline with the screen staying awake, in a UI that switches
between English (LTR) and Persian (RTL) at runtime. Later `[future]`, the same app gains a playable
Shelem mode on the same engine.

---

## 2. User stories `[v1]`

- **US-1** As a first-time player, I open the app, read the Hokm rules in Help in my own language,
  and start a match without leaving the app or reading anything outside it.
- **US-2** As a player mid-hand, I can always tell whose turn it is, which cards are legal for me,
  what trump is, and the current score — and I can never make an illegal move.
- **US-3** As a returning player, I switch the interface to Persian and it stays Persian after I
  kill and reopen the app, with the whole layout mirrored correctly.
- **US-4** As a player who wants a challenge, I choose easy, normal or hard and feel the bots get
  measurably stronger.
- **US-5** As a player, I finish a match (hand → points → first to 7) and can immediately start
  another or go back to the menu.
- **US-6** As a player, I am never interrupted by the screen turning off mid-hand, and my device
  sleeps normally again once the match is over.
- `[future]` **US-7** As a Shelem player, I open the same app and play Shelem with the same table,
  help and bot levels.

---

## 3. Acceptance criteria

Each AC is binary. "Pass" states exactly how a human or a test decides yes.

### A. Boot, platform, offline

- **AC-1 `[v1]`** Release APK cold-starts on an Android phone into the main menu in ≤ 5 s, with no
  crash, no dialog, and no network. **Pass:** install on a real device, turn on airplane mode, force-
  stop, launch; menu appears within 5 s; logcat has no fatal exception.
- **AC-2 `[v1]`** The dev preview runs on desktop/browser with the same UI and a full playable match.
  **Pass:** run the documented dev command; play one complete match in the preview; no console errors.
- **AC-3 `[v1]`** The app makes zero outbound network requests at any point. **Pass:** device in
  airplane mode for a complete match (boot → match end → app restart) with no failure; no HTTP client,
  analytics, crash reporter or remote font in the shipped bundle.
- **AC-4 `[v1]`** Rotating/again launching does not lose settings: language and bot difficulty
  survive process death. **Pass:** set fa + hard, force-stop, relaunch; both restored.
- **AC-5 `[v1]`** Portrait-locked on phones; on a tablet the portrait board is centred and nothing is
  clipped. **Pass:** rotate a phone — UI does not rotate or break; open on a tablet — layout intact.
- **AC-6 `[v1]`** The app never requires a permissions prompt beyond the keep-awake mechanism, and
  declining nothing: first launch shows no system permission dialog. **Pass:** fresh install, launch,
  observe.

### B. Language, RTL, strings

- **AC-7 `[v1]`** Switching en → fa at runtime changes **every** visible string within 1 s, sets page
  direction to RTL, and mirrors layout (menu order, scoreboard, seat positions, dialog alignment,
  back-button side). **Pass:** walk every screen in both languages; no clipped, overlapping or
  overflowing text in either.
- **AC-8 `[v1]`** In RTL the card faces are **not** mirrored: rank/suit corner stays top-left, suit
  symbols keep their orientation; only the surrounding layout mirrors. **Pass:** compare a card in
  en and fa side by side.
- **AC-9 `[v1]`** First launch picks `fa` when the OS locale starts with `fa`, otherwise `en`; a
  stored choice always wins over locale. **Pass:** install on a fa-locale device → Persian UI; switch
  to en, relaunch → English.
- **AC-10 `[v1]`** No untranslated content: a check fails the build if the en and fa dictionaries
  differ in key set, and no raw key (e.g. `menu.play`) or empty string can reach the screen.
  **Pass:** run the check (green) and screenshot every screen in both languages.
- **AC-11 `[v1]`** Persian UI and fa Help use the researched vocabulary: حاکم، حکم، کت، حکم‌کتی،
  دل، خشت، پیک، گشنیز. **Pass:** grep the fa dictionary and Help text for each term; each present and
  used in the correct sense.
- **AC-12 `[v1]`** Numbers render correctly in both directions: **Persian digits in the fa UI**
  (scores, trick counts, Help tables) and Latin digits in en; **card ranks stay Latin in both
  languages**; score "3 – 1" / "۳ – ۱" reads left-to-right as team A – team B, no reversed digits.
  **Pass:** compare scoreboard after the same hand in en and fa.

### C. Hokm match, end to end

- **AC-13 `[v1]`** New match deals the whole 52-card deck: 5 cards to each seat, then the trump
  screen, then 4 + 4 to each seat. No card is duplicated or missing on any screen. **Pass:** count
  cards per seat across a hand; 52 distinct at all times.
- **AC-14 `[v1]`** The trump-selection screen shows **exactly the hâkem's first 5 cards** (no more,
  no fewer) and 4 suit choices; picking trump deals the remaining 8 cards to each seat and the
  **same** player leads trick 1. **Pass:** count the 5 cards, count remaining deck after, observe
  leader.
- **AC-15 `[v1]`** Illegal cards are visibly disabled (dimmed, no lift/hover, no tap response) and
  precisely the legal set is playable: you must follow the led suit when able, otherwise every card
  is enabled. **Pass:** in trick play, tap every dimmed card — nothing is played; when void, all 13
  are playable.
- **AC-16 `[v1]`** Trick resolution is correct: highest trump wins if any trump was played, otherwise
  the highest card of the led suit; the winner is unmistakably indicated, and that seat leads next.
  **Pass:** unit-tested scenarios (trump present / absent / void) plus visual confirmation of the
  winner indicator and next leader.
- **AC-17 `[v1]`** Play order is anticlockwise and seats are fixed: me bottom, partner top, opponents
  left and right; the turn indicator advances anticlockwise. **Pass:** play a full trick and observe
  the indicator order.
- **AC-18 `[v1]`** Played cards stay readable for ≥ 600 ms before the trick clears, so a player can
  see what was won. **Pass:** time a trick resolution.
- **AC-19 `[v1]`** A hand ends the instant one team has 7 tricks; no 14th trick can be played; the
  hand summary shows tricks and the points earned. **Pass:** play to 7 tricks and confirm the summary.
- **AC-20 `[v1]`** Scoring matches the research: hand won 7–N with N ≥ 1 → **1** point; hâkem's team
  winning 7–0 → **2** (kt/kot, labelled in both languages); 7–0 against the hâkem → **3**
  (حکم‌کتی). **Pass:** verify each of the three outcomes (unit tests + a scripted/replayed match) and
  read the scoreboard.
- **AC-21 `[v1]`** Hâkem rotation: if the hâkem's team wins the hand, the **same** seat is hâkem next
  hand and the same seat deals; otherwise the hâkem role passes to the next seat anticlockwise (the
  hâkem's right-hand neighbour) and the previous hâkem deals. **Pass:** play two hands each way;
  confirm next trump screen shows the correct seat's 5 cards and the summary names the next hâkem.
- **AC-22 `[v1]`** The match ends the moment a team reaches the target (7); an end screen shows final
  score, winner, and both "play again" and "menu" actions; no further hand starts. **Pass:** play to
  7 points.
- **AC-23 `[v1]`** No illegal action, no deadlock, no crash: a complete match can be played start to
  finish; every turn offers at least one playable card; illegal input is impossible from any input
  method. **Pass:** one full recorded match + the engine test suite covering every rule above.
- **AC-24 `[v1]`** The match target is a single configurable value; setting it to 3 elsewhere in code
  produces a 3-point match that ends correctly. **Pass:** change the constant only, run one short
  match, revert.

### D. Bots: three genuinely different levels

- **AC-25 `[v1]`** Difficulty is chosen before a match (easy / normal / hard), labelled in both
  languages, and the choice is visible for the whole match (e.g. in the game header or pause sheet).
  **Pass:** pick each, start a match, see the label.
- **AC-26 `[v1]`** No bot ever plays an illegal card. **Pass:** the simulation harness reports 0
  illegal decisions over ≥ 20 000 decisions, all levels.
- **AC-27 `[v1]`** Difficulty ordering is measurable and reproducible: a seeded Rust simulation
  (`cargo run --release --bin sim` or an equivalent documented command) plays 1000 deals per pairing,
  each seat pair using one level, and prints a table of **team win rate per hand** with 95% CIs.
  Thresholds (the contract): normal-beats-easy ≥ 60%, hard-beats-normal ≥ 54%, hard-beats-easy ≥ 65%,
  and every CI excludes 50%. **Pass:** run the command; table meets every threshold.
- **AC-28 `[v1]`** Simulation determinism: same seed + same level pairing ⇒ byte-identical output
  (deal hash + decision log). **Pass:** run twice, diff.
- **AC-29 `[v1]`** Easy is weak by design (random among legal cards), normal uses sound basic
  strategy (follow/win tricks, protect trump), hard adds card counting/void tracking and better
  trump choice. Observable difference: hard's trump choice and lead choice visibly differ from
  easy's over sampled deals, and per AC-27 hard wins more. **Pass:** the sim's decision-mode log +
  the ordering table.
- **AC-30 `[v1]`** Every bot decision is presented between 350 ms and 1.5 s after the previous
  action — never instant, never stalling. **Pass:** measure 10 consecutive bot plays.
- **AC-31 `[v1]`** Bots never use hidden information (they see only their own hand + public played
  cards). **Pass:** engine review: bot input is the public state + own hand only; hidden hands are
  not passed to the policy.

### E. Cards and board visuals

- **AC-32 `[v1]`** All 52 faces and one back render as **inline SVG** (crisp at any size, no raster
  art, no emoji, no font-glyph suits), each face uniquely correct (rank × suit), one shared back.
  **Pass:** a card gallery at 96 px and 220 px width: 53 distinct, complete, no clipping, no
  missing glyphs.
- **AC-33 `[v1]`** No layout shift: sizing a card, resizing the window, and playing a card move no
  other element. **Pass:** browser performance panel shows CLS 0.00 across a trick; no element jumps
  while cards are removed.
- **AC-34 `[v1]`** Board reads as premium classic casino: green felt table, white cards with border
  and shadow, classic red/black suits, and no emoji anywhere in the UI. **Pass:** visual review
  against the brief, screenshot in both languages.
- **AC-35 `[v1]`** The table is legible on a 360×640 dp phone: four seats, hand, trick area and
  scoreboard all visible at once with no scrolling during play. **Pass:** test on the smallest
  supported device/emulator.
- **AC-36 `[v1]`** With OS reduce-motion enabled, card play and screen transitions are instant or
  ≤ 100 ms crossfades, and every action remains possible. **Pass:** enable reduce-motion, play a
  trick.
- **AC-37 `[v1]`** Trump is never communicated by colour alone: an icon + text label state the trump
  suit. **Pass:** inspect the header, and check with a grayscale screenshot.

### F. Keep screen awake

- **AC-38 `[v1]`** While a hand is in progress the display does not sleep. **Pass:** set the device
  screen timeout to 15 s, start a hand, do not touch the screen for 5 minutes — display stays on.
- **AC-39 `[v1]`** The wakelock is released outside a live hand: on returning to the menu, match end,
  or app background, the device sleeps per system timeout. **Pass:** leave to menu, wait 1 min —
  display dims/sleeps; verify the same in the browser preview (Screen Wake Lock released).

### G. Help page

- **AC-40 `[v1]`** Help is reachable from the main menu and from the in-game pause sheet, for both
  en and fa. **Pass:** navigate there from both entry points in both languages.
- **AC-41 `[v1]`** Help contains the **complete Hokm rules** in both languages, accurate to the
  research file: deck & rank order, A-high, anticlockwise play, 4 players/2 partnerships, hâkem
  selection, 5 → trump → 4+4 deal, follow-suit rule, trick winner, 13 tricks, 1/2/3 scoring, hâkem
  rotation, first to 7 wins. **Pass:** checklist against the research file section by section; no
  invented rule.
- **AC-42 `[v1]`** Help also documents **Shelem** as reference text in both languages, clearly
  marked "coming soon": 12-card deal + 4-card widow, card points A/10=10, 5=5, +5 per trick, total
  165, bidding 100–165 in fives, declarer discards, first-led suit = trump, pass/fail scoring, match
  to 1200. **Pass:** checklist against the research file; the "coming soon" marker visible in both
  languages.
- **AC-43 `[v1]`** Help includes the Persian/English card vocabulary table (دل، خشت، پیک، گشنیز،
  آس/تک، شاه، بی‌بی، سرباز، حکم، حاکم، کت، حکم‌کتی). **Pass:** read the table in both languages.
- **AC-44 `[v1]`** Help is scrollable on the smallest phone, no clipped text, and Back returns to the
  screen it was opened from. **Pass:** open from menu → back; open from pause → back.

### H. Accessibility minimum

- **AC-45 `[v1]`** Every interactive target (buttons, seat labels, pause, suit choices, hand cards'
  hit area) is ≥ 44×44 CSS px, with one measured exception: a fanned hand of thirteen cards cannot
  expose 44 px each on a 360 px board, so an overlapped hand card exposes ≥ 24 px (WCAG 2.2 AA 2.5.8)
  and the last card is fully exposed (56×78). **Pass:** measure with dev tools on the smallest device
  profile; the hand's exposed strip is asserted from the rendered rects in `e2e/match.spec.ts`.
- **AC-46 `[v1]`** Text contrast ≥ 4.5:1 and non-text UI contrast ≥ 3:1 in both languages. **Pass:**
  automated contrast/axe check on every screen, zero violations.
- **AC-47 `[v1]`** Cards are keyboard- and AT-usable despite being gesture-first: focusable in order,
  accessible name = rank + suit in the active language ("Queen of Hearts" / «بی‌بی دل»),
  Enter/Space plays a legal card, illegal cards are announced disabled, focus ring clearly visible.
  **Pass:** tab through the hand with keyboard + VoiceOver/TalkBack announcement check.
- **AC-48 `[v1]`** Turn and trick-winner changes are announced to assistive tech (live region), so a
  screen-reader user knows when to play and who won. **Pass:** VoiceOver/TalkBack run through one
  trick.
- **AC-49 `[v1]`** Suit is never encoded by colour alone on cards or buttons; each carries a shape
  and text/AT label. **Pass:** grayscale screenshot + AT label check.
- **AC-50 `[v1]`** During a match the language can be switched **from the pause sheet**, without
  leaving the match: the same en/فارسی control as the menu, both endonyms shown, the active one
  marked, strings and direction change within 1 s, and **Resume returns to the same match state**
  (same hand, scores and turn), not a new deal. **Pass:** pause mid-match, switch to fa, resume —
  the board is Persian and identical to the pre-pause board; screenshot in both languages.
- **AC-51 `[v1]`** The pause sheet behaves as a real modal: opening it moves focus into the sheet
  (its Resume action), Tab and Shift+Tab cycle only through the sheet's controls, Escape resumes,
  and the board and header behind it are inert — not focusable and not activatable. Closing it
  returns focus to the control that opened it. **Pass:** keyboard-only run: open Pause, tab through
  every control and back, press Escape; focus never lands on a card, the sheet or a header button,
  and no card is played while the sheet is open.
- **AC-52 `[v1]`** Pausing a live match freezes it: while the sheet is open no bot moves, no trick
  resolves and no hold timer fires; Resume continues from exactly the board that was paused (same
  cards on the table, same turn). **Pass:** pause on a bot's turn, wait 10 s, Resume — the board is
  unchanged and play continues from there.

---

## 4. Non-goals and out of scope

Explicitly dropped; none of these may leak into v1 work.

| Item | Where it went |
|---|---|
| Playable **Shelem** engine, bidding, widow, 165-point scoring | `[future]` Shelem release; v1 only ships Shelem **Help text** (AC-42) |
| Online / network multiplayer, lobby, matchmaking | `[never]` for v1 — offline single-player only |
| Accounts, login, cloud sync, leaderboards | `[never]` v1 |
| Ads, analytics, telemetry, crash reporting | `[never]` — violates AC-3 |
| Pass-and-play / hot-seat on one device | `[never]` v1 (explicitly excluded by product decision) |
| iOS build | `[future]` — same codebase must not be blocked, but no iOS artifact in v1 |
| Shipped web build for the browser | `[never]` — browser is a **dev preview only** |
| 2-player and 3-player Hokm variants | `[never]` v1 |
| House re-deal variants (no court card in hâkem's hand, "under ten") | `[never]` v1; may be documented in Help as variants, not implemented |
| Shelem optional modes (Nares, Ace-Nares, Sarres) | `[future]`, Help reference only |
| Sound effects and music | `[never]` v1 — decided: silent app (no assets, no audio deps); revisit after launch |
| Save/resume of an interrupted match | `[never]` v1 — matches are minutes long; abandoning returns to menu after a confirm |
| Theme picker / light–dark / custom themes | `[never]` v1 — one classic casino theme (AC-34) |
| Animations beyond card play, trick clear and screen transition | `[never]` v1 |
| Tutorial / guided first game / hints | `[never]` v1 — Help page only |
| In-game chat, emotes, player names, avatars | `[never]` v1 |
| Localisation beyond en and fa | `[never]` v1 |
| Difficulty auto-scaling, ELO, persistent stats | `[never]` v1 |

---

## 5. Constraints

- **Stack (fixed):** React + TypeScript (Vite) frontend; **Tauri v2** shell; **Rust** engine in
  `src-tauri`. Rules engine, deal, scoring, rotation and bots live in Rust; the React layer is
  presentational and holds no game rules.
- **IPC:** engine exposed through typed Tauri commands (serde models shared with generated/typed TS
  contracts). No untyped `invoke` string payloads in feature code.
- **TypeScript:** `strict: true`; `any` forbidden; `npm run lint && npm run build` must pass.
- **Rust:** `cargo clippy` clean, `cargo test` green; no `.unwrap()`/`.expect()` on request paths per
  `agent/development-policy.md`; engine must be a lib crate so tests and the sim binary can use it.
- **Offline & private:** no network dependencies at runtime; all assets bundled (fonts included, no
  remote font loading).
- **Android:** portrait-locked, arm64 release APK, size sanity ≤ 30 MB; Android first, iOS later from
  the same codebase (so no Android-only logic inside the engine).
- **Card art:** inline SVG components only; no raster card images; felt texture (if any) small and
  bundled.
- **Keep-awake:** must use a Tauri v2 keep-awake mechanism on Android and the Screen Wake Lock API in
  the browser preview; releasing is mandatory (AC-39). No background service.
- **i18n:** all strings from day one through a single dictionary mechanism; no hardcoded UI text; RTL
  via CSS logical properties and a page-level `dir`, not per-component hacks.
- **Dependencies:** no new runtime dependency without a one-line justification in the step report;
  prefer platform/std features. No UI kit, no animation library, no HTTP client, no state-management
  library pulled in "for later".
- **Touch-first:** no hover-only affordances; every affordance works with a single tap ≥44 px.
- **Research:** `research/card-games-rules.md` is authoritative for rules and vocabulary.
- **Repo hygiene** per `agent/AGENT.md`: step docs in `agent/NN-step-<slug>/`, reports in
  `reports/NN-<slug>.md`, no stray markdown in the project root.
- **Shelem-proofing (architectural constraint, not a feature):** the engine must separate
  "trick-taking core" (deck, seats, follow-suit, trick resolution, turn order) from "Hokm rules"
  (deal, trump call, kot scoring, hâkem rotation) so a Shelem module can be added without editing the
  core. No Shelem UI, bidding state or 165-point scoring in v1.

---

## 6. Assumptions

Defaults chosen here so the architect does not invent them.

| # | Assumption | Rationale |
|---|---|---|
| A1 | Match target = **7** points, held as a single named constant | Decided product rule; constant keeps AC-24 testable |
| A2 | First hâkem = **random seat**; no ace-flip ceremony | Research says an app may pick randomly |
| A3 | Deal = 5 to each → trump call → 4 → 4 | Per research; the trump screen interrupts the deal |
| A4 | No re-deal variants (no "no court card" or "under ten" re-deal) | House variants; excluded from v1 |
| A5 | A hand is exactly 13 tricks in total but **ends** at 7 for a team | Per research ("hand ends as soon as a team has 7") |
| A6 | Kot = 7–0 by hâkem's team (2 pts); hâkem-koti = 7–0 against hâkem (3 pts); 7–N (N≥1) = 1 pt | Research scoring, stated exactly |
| A7 | Bot think floor 350 ms, cap 1.5 s (hard level may use the full cap) | Human-paced feel without stalling; bounded so the sim stays fast |
| A8 | Easy = uniformly random **legal** card; hard may use only public info + own hand | Defines the level ladder and fairness (AC-29, AC-31) |
| A9 | Default language: `fa` if OS locale is `fa*`, else `en`; stored choice wins | Matches target audience without surprising non-fa devices |
| A10 | Default difficulty = **normal** | Standard difficulty; easy and hard are opt-in |
| A11 | **No audio at all in v1** (no SFX, no music, no mute setting) | Smallest surface; avoids licensing; revisit post-launch |
| A12 | **No mid-match save/resume**; leaving a live match asks for confirmation and returns to menu | Matches are short; persistence adds state-migration cost |
| A13 | Score displayed as "your team vs their team" with the kot bonus labelled on the hand summary | Makes 1/2/3 visible rather than silent |
| A14 | Played cards hold ≥600 ms before clearing; no automatic "fast play" option in v1 | Readability over speed |
| A15 | Cards render at a responsive width (roughly 64–96 px in hand, larger in the trick area) via SVG viewBox; no fixed pixel art | Crispness at any DPI (AC-32) |
| A16 | Portrait lock applies to all phone sizes; on tablets the portrait board is letterboxed | Simpler layout contract; landscape is out of scope |
| A17 | Reduced-motion inherited from the OS; no in-app motion toggle in v1 | Platform setting is enough for one shipped default |
| A18 | Seats are anonymous ("You", "Partner", "Opponent left", "Opponent right") — no names/avatars | No accounts, no identity in v1 |
| A19 | In the browser preview keep-awake is best-effort (Wake Lock API); full behaviour is verified on Android | Browser cannot guarantee a wakelock |
| A20 | App identity: display name "Varagh / ورق"; bundle id `app.varagh` (architect may adjust id) | Consistent naming across stores and code |

---

## 7. Open questions for the user

Only three; each changes the build.

1. **Card artwork source.** Hand-author the 52 faces + back as our own SVG (full control, ~2–3× the
   art effort), or adapt an existing redistributable deck (faster, requires its licence/attribution in
   Help or an About line)? Recommendation: hand-author in a compact classic style — it matches
   "genuine, not stock" and avoids licence drift. **Blocks:** card-art task sizing, licensing line in
   Help.
2. **Interrupted-match persistence.** Is "resume the match after the app is killed" required in v1?
   Recommendation: no (A12). **Changes:** whether an engine state serializer + save format is in
   scope — a real chunk of the engine work.
3. **How strong must "hard" be?** Weakest acceptable: clearly better than normal on the AC-27 proxy
   (heuristic + card counting, no search). Stronger option: a search/Monte-Carlo bot that can beat a
   decent human — significantly more engine work and sim time. Recommendation: heuristic hard now,
   search later. **Changes:** bot task size, possibly the AC-27 thresholds.

---

## 8. Backlog draft

Task candidates for the architect to formalize into `tasks.md` (architect is the sole writer there).
Each is one session and independently readable.

1. **Project skeleton that runs.** Vite + React + TS strict + Tauri v2 with an empty Home screen,
   lint/typecheck/test/build all green, plus a trivial Rust command round-trip test. Covers: AC-2
   (partially).
2. **Design tokens and casino table shell.** Colour/space/type tokens, green felt table layout, four
   seat slots, hand rail, scoreboard and header; sane on 360×640. Covers: AC-34, AC-35.
3. **SVG card system.** 52 faces + back as inline SVG components, gallery route at two sizes, rank/
   suit accessible names. Covers: AC-8, AC-32, AC-33, AC-47.
4. **i18n + RTL foundation.** Dictionary mechanism, en/fa dictionaries, runtime switch, persisted
   choice, page `dir`, key-parity build check. Covers: AC-4, AC-7, AC-9, AC-10, AC-12.
5. **Rust Hokm engine core.** Deck, shuffle with seed, deal 5→4→4, trump call, turn order, legal-move
   computation, trick resolution, hand end, match end — with unit tests for every rule. Covers:
   AC-13, AC-15, AC-16, AC-17, AC-19, AC-23.
6. **Scoring and rotation.** 1/2/3 kot scoring, hâkem rotation and dealer handover, configurable match
   target, hand summary model. Covers: AC-20, AC-21, AC-22, AC-24.
7. **Typed IPC bridge and match screen wiring.** Tauri commands + typed TS contracts + engine state
   reducer in the UI; playable match on desktop with placeholder card faces. Covers: AC-2, AC-3,
   AC-23.
8. **Bot levels and simulation harness.** Easy/normal/hard policies, seeded sim binary, determinism,
   strength thresholds. Covers: AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31.
9. **Trump screen and interaction polish.** Trump screen with the hâkem's 5 cards, dimmed illegal
   cards, trick hold ≥600 ms, turn/winner indicators, reduced-motion behaviour. Covers: AC-14, AC-15,
   AC-18, AC-36, AC-37.
10. **Help page (both games, both languages).** Hokm full rules, Shelem reference marked "coming
    soon", vocabulary table, reachable from menu and pause. Covers: AC-40 to AC-44.
11. **Keep-awake.** Android wakelock via Tauri, Wake Lock API in preview, release on exit/background.
    Covers: AC-38, AC-39.
12. **Accessibility pass + Android release packaging.** Target sizes, contrast, live-region
    announcements, portrait lock, release APK, offline verification. Covers: AC-1, AC-5, AC-6,
    AC-45, AC-46, AC-48, AC-49.

---

## Decision log

- 2026-12-13 Created. v1 = Hokm only; Shelem Help text ships in v1, playable Shelem deferred.
  Offline single-player vs bots; no audio, no accounts, no analytics, no save/resume, single theme.
  Rules frozen to `research/card-games-rules.md`; match target 7 as a constant; three open questions
  listed in §7.
- 2026-12-13 **Gate 1 approved by user.** §7 resolved: (1) card artwork = hand-authored SVG deck,
  own work, no third-party deck/licence line; (2) no match resume — killed app = match lost, confirm
  on leaving; (3) hard bot = heuristic + card counting in v1, search-based bot deferred.
- 2026-12-13 **Gate 2 approved by user.** Plan binding in `agent/01-step-hokm-v1/`. Amendments:
  JDK 21 pinned via mise before Android init; K/Q/J must be distinguishable at 96 px by shape.
  Numerals: **Persian digits in UI for fa, Latin digits on cards** (AC-12 updated); score stays a
  bidi-isolated LTR island. Sim sample: 1000 seeds × 2 mirrored sides per pairing.
- 2026-12-13 **Card art accepted by user** after three fidelity rounds: the deck is
  geometric-premium — real-deck proportions (pips 19% of width, band 56.5% of height, corner suit 24
  units, one inner rule), K/Q/J distinct by silhouette at 96 px — with no drawn faces. An illustrated
  half-figure court pass is a possible later art task, not a v1 requirement.
- 2026-12-13 **Control borders.** `--surface-line` measured at 1.36:1 on the felt; the user chose a
  `--control-line` token at ≈3:1 for interactive borders (WCAG 1.4.11), hairline kept for dividers.
- 2026-12-13 **AC-27 hard bot.** The heuristic-only hard bot measured 0.5105 vs normal (20 000
  games: 0.5087, CI excluding 50%), so the Gate-1 "heuristic + counting" reading could not meet the
  0.54 contract. The user funded the deferred search: hard is now a sampled one-hand lookahead over
  hands consistent with the public state (24 samples, counting policy as the rollout and the trump
  call). Measured 1000 deals × 2 mirrored sides: 0.5845, CI [0.5628, 0.6059]. Threshold unchanged.
  The strength gate runs in release (`cargo test --release --test bots_ac`); a debug sim is minutes.
- 2026-12-13 **Leaving a live match.** The pause sheet's "back" returns to the menu and the match
  stays in memory, so resuming from the board is the same session, not a save file; the bots wait
  while the board is off screen. Killing the app still loses the match (no resume). There is no
  "abandon match?" dialog, because leaving the board abandons nothing, and an OS kill cannot be
  confirmed with a dialog.
- 2026-12-13 **AC-45 exception.** Thirteen cards at 44 px each need 584 px; the board is 360. The
  brief and the AC now state the honest floor (24 px exposed strip, 56×78 card box, last card fully
  exposed) and the e2e measures it from rendered rects rather than from the constants.
- 2026-12-13 **The 600 ms trick hold lives in the UI.** The engine has no pause: it clears the trick
  the moment the fourth card lands and exposes it as `last_trick`. The board holds that frame with
  the winning slot outlined and the bot loop waits for it, so a bot can never refill the table
  before the player has seen who won. The timer is **740 ms**: the fourth card fades in for 140 ms,
  so 740 is what makes 600 ms of the frame *legible*. Under OS reduce-motion there is no hold at all
  (the frame never survives a tick); the reduced-motion run asserts exactly that — no four-card
  frame — after proving the probe watched the hand, and the normal run asserts ≥700 ms.
- 2026-12-13 **The trump sheet and hand summary move the board once, by design.** Both live in the
  rail's own row, so entering moves the hand up by the panel's height (~0.197 CLS at hand end).
  AC-33 is about *play* — a move moving another element — and the gate for that is an asserted
  ≤0.01 during a trick plus a per-frame check that the summary never shares the screen with four
  held cards. The panel entry is accepted, bounded in e2e so a collapse still fails; an overlay
  would remove it but would move the sheet the design brief places above the hand.
