# Step 02 — Execution Checklist (Shelem v1)

> **Rule:** check `[x]` immediately on completion with one line of measured evidence (a command and
> its numbers), as the Hokm step did. Task spec = this file; rationale and contracts = `plan.md`
> (D1–D11).
> **Ordering law:** the contract is widened once, before any rule is written; engine rules before
> any board wiring; the auction before the exchange; the exchange before the summary; bots + sim
> before the match screen is called done; the language/a11y sweep before the report; the report
> before the user's device pass.
> **Every task is one session for one developer, and no task may end on a red tree.** The green
> rule: each task finishes by running its "Green" line in full — `cargo test --workspace`,
> `cargo clippy --workspace --all-targets -- -D warnings`, `cargo fmt --all --check`,
> `pnpm lint && pnpm build && pnpm test`, and `pnpm e2e` once a spec exists for it. A task that
> cannot leave a command green does not land; it shrinks until it can.

## Dependency graph

```
T1 → T2 → T3 → T4 → T5
T4, T5 → T6 → T7 → T8 → T9
T4 → T10                    (parallel with T6–T9; engine/bots only)
T7, T8, T9 → T11
T9 → T12                    (Help words must match the shipped UI words)
T5, T9, T10, T11, T12 → T13 → T14
```

Serial spine: T1→T2→T3→T4→T5→T6→T7→T8→T9→T11→T13. Parallel windows: **T10 ∥ T6–T9** (after T4),
**T12 ∥ T11** (after T9). T5 is a thin pin task on the critical path; it is separated from T1 because
T1 lands the shape, T5 lands the full Shelem coverage once every phase exists.

---

## Phase 0 — Gate 1 / Gate 2

- [x] `[@Researcher]` Gate 1 spec approved: `specs/shelem/spec.md` (AC-1…AC-45, the five §0
  decisions, A1–A17), 2026-12-14.
- [x] `[@Architect]` Gate 2 plan approved 2026-12-14: `plan.md` + this file, all ten §5
  interpretations signed off (two-row exchange, one `made` flag, the tie-break, the fixed target).

## Phase 1 — Contract and engine

- [x] **T1 · Scaffold + one passing test + the single wire change** — done 2026-12-14, commit `T1`.
  Gate: `cargo test --workspace` 70, `pnpm lint/build/test` 61, `pnpm e2e` 33/33, fixture diff only
  the documented fields.
  Goal: a green tree where the shared contract is widened once (plan D2), and a Shelem match can be
  started and asked for its view; no rule is implemented yet, and nothing pretends it is.
  Files: `crates/hokm-engine/src/lib.rs` (`pub mod shelem`, `SHELEM_MATCH_TARGET: u16 = 1200`,
  `MATCH_TARGET` untouched), `crates/hokm-engine/src/api.rs` (`Game`, `Phase::{Auction,Discard}`,
  `Action::{Bid,Pass,Discard}`, `AuctionView`/`Bid`, `ShelemHand`, `HandSummary` changes,
  `MatchView` fields, `Session` + `Engine::handle` dispatch, `EngineError::IllegalBid`),
  `crates/hokm-engine/src/shelem/{mod,state,view}.rs` (opening state only: seeded first dealer,
  `phase: Auction`, `current: dealer.next()`, empty auction view), `crates/hokm-engine/src/hokm/
  view.rs` (the `u16` casts only), Hokm test literals that meet the widened fields,
  `tests/contract_fixture.rs` + `contract/fixture.json` (regenerated), `src/ipc/types.ts`,
  `src/test/{contract,wire,announce,sample}.ts` (the widened fixture literals and key pins),
  `src/screens/Match.tsx` (one guard: Hokm's `next_hakem` is now optional — no copy change),
  `src/game/useMatch.ts` (`start(game, difficulty)`), `src/App.tsx` /
  `src/screens/Menu.tsx` (pass `'hokm'` until T6).
  ACs: AC-2 (guard: every Hokm suite green), the contract half of AC-5…AC-28.
  Verify: `UPDATE_FIXTURE=1 cargo test --test contract_fixture`, review the diff (expected:
  `game`, widened `target`/`scores`, `hakem` nullability, `auction`, `last_hand.shelem`), then
  `cargo test --test contract_fixture`; `cargo test --workspace`;
  `cargo test -- --list | rg 'shelem|illegal_bid'`; `pnpm lint && pnpm build && pnpm test`.
  Done: `start_match { game: "shelem", seed: Some(7) }` answers `game:"shelem"`, `phase:"auction"`,
  `target:1200`, `scores [0,0]`, `hakem:null`, `auction` present, `your_hand []`; the Hokm fixture
  steps differ only by the documented fields; the TS runtime domain check accepts every emitted
  string.
  Green: the Verify block, plus `pnpm e2e` (all shipped specs) with no expectation edited.

- [x] **T2 · Engine: deal and auction, including the forced opening bid** — done 2026-12-14.
  Gate: `cargo test --workspace` 73, 7 new AC tests in `tests/shelem_rules_ac.rs`, lint/build/61 unit.
  Goal: a Shelem hand deals 12×4 + a 4-card widow and runs a complete auction whose legal sets are
  exactly AC-9's, with the last seat forced to open at 100 when the other three pass.
  Files: `crates/hokm-engine/src/shelem/{deal,auction,state,view}.rs`,
  `crates/hokm-engine/tests/shelem_rules_ac.rs`.
  ACs: AC-5, AC-8 (engine input: turn, best bid, holder, per-seat actions), AC-9 (engine half),
  AC-10, AC-11, AC-12 (engine half), AC-13 (engine half); A2/A3/A4.
  Verify: `cargo test --test shelem_rules_ac`; `cargo test -- --list | rg 'shelem.*ac(5|8|9|10|11|12|13)'`.
  Done: a fixed-seed deal is a permutation of 52 with 12/12/12/12/4 at every prefix and no
  duplicate; refusals proven for 95, 99, 101, 166, a repeat of the best, a bid after passing and a
  fourth pass with no bid (`IllegalBid`); three scripted auctions (plain, jump to 165, last-seat
  uncontested) name the right declarer; the forced seat's view has `may_pass:false` and
  `legal_bids [100,105,…,165]`; a 1000-seed scripted auction loop ends with a declarer every time
  (`no_declarer == 0`). `auction` carries `high`, `bids`, `passed`; no deal leaves a stale card.
  Green: `cargo test --workspace`, clippy, fmt (no UI touched).

- [x] **T3 · Engine: widow pickup, discard, trump from the first lead, the 13-trick ledger** —
  done 2026-12-14, depends on T2.
  Goal: the declarer takes the widow (16 cards), discards exactly four into the ledger as the team's
  first trick, trump is set by the first card led, and the hand plays out 12 tricks on the shared
  core with no early end.
  Files: `crates/hokm-engine/src/shelem/{state,view,mod}.rs`, `crates/hokm-engine/tests/
  shelem_rules_ac.rs`.
  ACs: AC-6 (engine half), AC-7 (engine counts), AC-16 (rules), AC-17 (engine), AC-18, AC-19
  (engine half: the same `bot_turn`→`act` path), AC-20 (shared rule set); A5/A8/A10.
  Verify: `cargo test --test shelem_rules_ac`; `rg 'crate::hokm' crates/hokm-engine/src/shelem`
  → empty.
  Done: after the auction the declarer's `your_hand.len() == 16` and every other seat's is 12; a
  `discard` of A,A,5,2 yields `tricks_won [1,0]`, `card_points [25,0]` and leaves 12 cards; a
  3-element or 5-element JSON discard fails to deserialize, and a non-held card is refused; the
  discarded cards appear in no view/observation and never in `played`/`last_trick`; before the lead
  `trump == null`, after it `trump == Some(first card's suit)`; 12 played tricks + the discard trick
  end the hand; every trick resolves through `core::trick` (no re-derived winner).
  Green: `cargo test --workspace`, clippy, fmt; the existing Hokm suites still green.

- [x] **T4 · Engine: scoring, summary, rotation, target, match end** — done 2026-12-14, depends on
  T3. Gate: `cargo test --workspace` 100 pass; 6 new AC tests plus the scoring unit tests.
  Goal: Shelem's hand scoring (bid floor, failed bid 0, slam 330), the full summary payload, the
  dealer rotation, and a 1200-point match that ends correctly, including the both-over case.
  Files: `crates/hokm-engine/src/shelem/{scoring,state,view}.rs`, `crates/hokm-engine/src/lib.rs`,
  `crates/hokm-engine/tests/shelem_rules_ac.rs`.
  ACs: AC-21, AC-22, AC-23, AC-24 (engine data), AC-25 (payload), AC-26 (engine half), AC-27,
  AC-28 (engine half); A1/A6/A7.
  Verify: `cargo test --test shelem_rules_ac`; `cargo test -- --list | rg 'shelem.*ac(21|22|23|25|26|27)'`;
  `cargo test --workspace`.
  Done: a seeded complete-hand loop asserts every hand sums to ≤165, exactly 165 when the bid is
  made, 330 only for a 13-trick slam, and 0 for a failed declarer with the opponents keeping their
  raw; three scripted hands (above/exactly/below the bid) produce the stated totals; the 13-trick
  and both-zero award branches are asserted on `score_hand` and a constructed ledger (random play
  never slams — the Hokm T8 precedent); the summary carries card points, trick points, hand score,
  bid, declarer, made, slam, and never a discarded card; `with_target(Some(s), Normal, 100)` ends a
  match at the right hand; both teams over the target → higher total wins, exact tie → the final
  hand's higher award; the dealer advances one seat each hand; `SHELEM_MATCH_TARGET == 1200` while
  `MATCH_TARGET == 7`.
  Green: `cargo test --workspace`, clippy, fmt.

- [x] **T5 · One typed fixture covers both games** — done 2026-12-14, depends on T4. Gate:
  fixture 180 steps / 475 KB regenerated byte-identically; `pnpm test` 61, `pnpm e2e` 33/33.
  Goal: `contract/fixture.json` is the single committed pin for both games and every Shelem phase,
  action and view shape, and any wire drift fails `pnpm test`.
  Files: `crates/hokm-engine/tests/contract_fixture.rs`, `contract/fixture.json`,
  `src/test/contract.test.ts`, `src/ipc/types.ts` (final shape).
  ACs: the wire half of AC-5…AC-28; the "one typed fixture" constraint.
  Verify: `UPDATE_FIXTURE=1 cargo test --test contract_fixture`, inspect the diff, then
  `cargo test --test contract_fixture`; `pnpm test`; `pnpm build`.
  Done: the file holds a Hokm session and a Shelem session; the Shelem steps include
  `start_match {game:"shelem"}`, a bid, a pass, an overcall, the forced opener (`may_pass:false`,
  a 100), a `discard` whose JSON array is length 4, a lead (trump goes null → suit), a completed
  trick, a hand end with `last_hand.shelem` non-null and a `next_hakem` of null; `contract.test.ts`
  asserts the exact key list of `MatchView`, `AuctionView`, `Bid`, `ShelemHand`, `HandSummary`,
  `BotTurn`, the three new action shapes, the `PHASES`/`ACTIONS`/`GAMES`/`ENGINE_ERRORS` domains,
  and that both `game` values and every new phase occur. Writing the file again is byte-identical.
  Green: the Verify block, plus `pnpm lint`.

## Phase 2 — Board and interaction

- [x] **T6 · Menu game picker, last played, resume/new match** — done 2026-12-14, depends on T4,
  T5. Gate: `pnpm e2e --project=shelem` 5/5; two shipped races fixed (see the commit).
  Goal: the menu offers Hokm/Shelem beside difficulty, marks the game played most recently, and
  keeps the shipped one-live-match semantics across games.
  Files: `src/screens/Menu.tsx`, `src/App.tsx`, `src/i18n/{en,fa}.ts` (`menu.game`, `game.hokm`,
  `game.shelem`), `src/styles/components.css` (segmented reuse only), `src/components/Table.tsx`
  (`data-phase` test hook beside `data-seq`), `vite.config.ts` (`devBridge('/__engine3')` so the new
  spec never resets `match`/`wake` mid-hand), `playwright.config.ts` (a `shelem` project depending
  on `app`, ignored by `app`), `e2e/shell.spec.ts`, `e2e/i18n.spec.ts`, `e2e/shelem.spec.ts`
  (selection/resume only; the auction walk lands in T7 on the same route).
  ACs: AC-1, AC-2, AC-3, AC-4.
  Verify: `pnpm e2e -- shell i18n`; `pnpm e2e -- shelem` (the two AC-4 walks);
  `pnpm lint && pnpm build && pnpm test`.
  Done: fresh profile marks Hokm; play a Shelem match, relaunch (new context) → Shelem marked; both
  options are reachable with Tab+Enter and ≥44×44; starting Shelem, going to the menu and switching
  the choice to Hokm leaves the Shelem board's `data-seq`/`data-phase` exactly as they were, and
  Resume returns to it; New match starts a fresh Hokm match (0–0, hand 1); Hokm's own path behaves
  exactly as shipped; no engine request is sent by choosing a game.
  Green: all commands; the shipped Hokm e2e unchanged and passing.

- [x] **T7 · Auction screen and session wiring** — done 2026-12-14 (commit `T7`), depends on T6.
  Gate: `shelem` 12/12 (structure, legal set exactly, keyboard bid, 165 closing, bot pacing, 360×640
  fit, fa switch, axe 0 in en+fa); Hokm unchanged. Residual: no deterministic UI fixture for the
  forced-opening panel — asserted from the engine's data when reached.
  Goal: a fully playable auction on the shipped board — turn, best bid and holder, every seat's
  action, the exact legal sit, the forced-opening line, and announcements — one tap per bid at
  360×640.
  Files: `src/components/AuctionPanel.tsx`, `src/screens/Match.tsx` (phase prompt, header later in
  T9), `src/components/Table.tsx` (`ReactNode` title), `src/game/{useMatch,announce,keepAwake}.ts`
  (turn phases, bot loop for auction, sentences, `LIVE_PHASES`), `src/i18n/{en,fa}.ts`
  (`auction.*`), `src/styles/components.css`, `e2e/shelem.spec.ts` (uses the `/__engine3` route
  and `shelem` project added in T6), `src/test/shelem.test.ts` (announcement sentences in both
  locales).
  ACs: AC-8, AC-9 (UI half), AC-10, AC-11, AC-12 (UI half), AC-13, AC-14, AC-15, AC-35 (live-phase
  list), AC-37 (auction strings), AC-41 (auction announcements).
  Verify: `pnpm e2e -- shelem`; `pnpm test`; `pnpm e2e -- a11y` (no new violations on the auction
  even before T11's full sweep); `pnpm lint && pnpm build`.
  Done: the panel shows whose turn, the best bid and its holder, each seat's value or pass; the
  offered values equal `view.auction.legal_bids` plus Pass exactly; a 3-pass auction with no bid
  shows one short line, a disabled Pass described by it, and focuses 100 (assert focus and
  `aria-describedby`); bidding by keyboard twice, including an overcall, moves the engine and the
  focus; a bot bid arrives after its `think_ms`; no horizontal or vertical scroll at 360×640 and
  all 12 hand cards, the score and four seats stay visible; a mid-auction language switch changes
  every label and keeps the engine state.
  Green: all commands; the Hokm trump call still behaves as shipped.

- [x] **T8 · Widow exchange, discard and trump surfaces** — done 2026-12-14 (commit `T8`),
  depends on T7. Gate: `shelem` 18/18 at 360×640 — 8+8 rows fully exposed and in bounds, 3/4/5
  selection states with Undo, discarded labels absent from DOM and AT tree, trick count 1 and
  "Trump not set" before the lead then the gold pill, a bot declarer exchanging itself with no tap,
  axe 0 in en+fa, CLS 0 by the metric (0.23 reflow after the tap, same as the shipped sheets).
  Goal: the declarer selects exactly four of 16 cards (select/undo/confirm), the discard is visibly
  the team's first trick, "trump not set" becomes the trump pill on the first lead, and a bot
  declarer's exchange runs itself at bot pacing.
  Files: `src/components/DiscardPanel.tsx`, `src/components/HandRail.tsx` (select mode + `aria-pressed`,
  2×8 layout), `src/cards/CardButton.tsx` (selected state: lift + check, **not** gold),
  `src/screens/Match.tsx` (prompt precedence, trump-not-set pill), `src/game/useMatch.ts` (discard
  phase in the bot loop), `src/game/announce.ts`, `src/i18n/{en,fa}.ts` (`discard.*`, `trump.unset`),
  `src/styles/components.css`, `e2e/shelem.spec.ts`.
  ACs: AC-6 (UI and AT tree), AC-7, AC-16, AC-17 (UI half), AC-18, AC-19, AC-36, AC-41 (discard/
  trump sentences).
  Verify: `pnpm e2e -- shelem`; `pnpm test`; `pnpm e2e -- a11y`.
  Done: at 16 cards every card is fully exposed with a ≥24 px strip in two rows of eight (no
  scroll, no clipping at 360×640); selecting 3 or 5 cannot confirm (the button is unavailable and
  the action type cannot carry it), 4 + confirm leaves 12 cards and no discarded card appears in
  the DOM/AT; before the lead the pill slot reads "Trump not set" with a shape, after the lead it is
  the shipped gold pill; the declarer team's trick count reads 1 before the first card is played;
  a bot-declared hand completes the exchange and the lead without a human tap; CLS across the
  exchange ≤ 0.01 (measured, not logged).
  Green: all commands.

- [x] **T9 · Shelem header, hand summary, match end and rematch** — done 2026-12-14, depends on T8.
  Gate: `pnpm lint`, `pnpm build`, `pnpm test` 67, `pnpm e2e` 54/54 twice, `cargo test --workspace`
  105, clippy/fmt clean.
  Goal: the contract is readable all hand (declarer, bid, both teams' tricks), the summary's rows
  add up to the scoreboard change, and a real 1200 match ends with Play again / Menu.
  Files: `src/screens/Match.tsx` (header second line), `src/components/Header.tsx` (node title),
  `src/components/HandSummaryPanel.tsx` (Shelem rows + made/failed/slam), `src/screens/MatchEnd.tsx`
  (replay game), `src/i18n/{en,fa}.ts` (`summary.shelem.*`, `announce.made`/`announce.failed`/
  `announce.slam`), `src/styles/components.css`, `src/test/shelem.test.ts` (summary arithmetic from a
  serialized summary), `e2e/shelem.spec.ts`.
  ACs: AC-24, AC-25, AC-26 (UI half), AC-27 (constant surfaced nowhere as a setting), AC-28, AC-36.
  Verify: `pnpm e2e -- shelem` (full match); `pnpm test`.
  Done: the header carries a second line naming the declarer, the bid and both teams' running
  tricks from the moment the auction closes, never before, and it still reads the same late in the
  hand (checked at 6 tricks against the engine's own counts, 360 px wide, no document overflow); the
  summary shows, for both teams, tricks, card points, trick points and hand score, plus the bid,
  the declarer and made/failed in words (`data-made`, no colour alone); the unit test proves the
  arithmetic from a serialized summary for a made, a failed and a slam hand, and the e2e proves the
  wired one — every hand of a whole match is compared with the engine's own halves (card + 5×tricks
  = the raw, 100 card points in the deck, 165 in the hand unless a slam pays 330) and with the
  scoreboard delta; a full 1200 match ends in 15–16 hands inside the 240 s budget at `?think=0` with
  reduced motion; Play again deals 0–0 hand 1 with no summary and no contract line; Menu from the
  end screen offers Play, no Resume and no New match.
  Deviations: the sentences are `announce.shelemMade`/`announce.shelemFailed`/`announce.slam` (the
  plan's `announce.made`/`failed` would collide with nothing but read less clearly in the file).
  Two harness fixes found by this task: `HandRail` measures the board with `clientWidth` (a
  transient scrollbar made sixteen cards wrap into three rows), and `reachTrumpSheet` in
  `e2e/match.spec.ts` waits for a different deal before reading the sheet (the previous match's
  sheet is briefly on screen while the new one starts — a flake that predates this task).
  Green: all commands; `pnpm e2e` (all projects) green twice in a row.

## Phase 3 — Bots and the strength gate

- [x] **T10 · Bots that bid and play + the Shelem strength simulation** — done 2026-12-14 (commit
  `b1453e9`), depends on T4; taken before T7 because an auction with no bot bid stalls the board.
  Gate: at 1000 deals normal:easy 83.6%, hard:normal 57.9%, hard:easy 84.3%, CIs clear of 50%,
  `illegal`/`no_decl`/`no_out` 0, two runs identical; workspace 105; clippy/fmt clean.
  Goal: all three levels bid legally and differently (shared estimator, level-tuned aggression) and
  the release sim proves the AC-30 ladder, made-rate and mean bid with zero illegal moves, zero
  stalls and byte-identical reruns.
  Files: `crates/hokm-engine/src/bot/{mod,strength,bid,easy,normal,hard}.rs`,
  `crates/hokm-engine/src/bin/sim.rs` (`--game shelem` + columns),
  `crates/hokm-engine/tests/shelem_bots_ac.rs`.
  ACs: AC-29, AC-30, AC-31, AC-32, AC-33; A9/A17.
  Verify: `cargo run --release --bin sim -- --game shelem --deals 1000 --seed 42
  --pairings easy:normal,normal:hard,easy:hard` twice + `diff`; `cargo test --release --test
  shelem_bots_ac`; `cargo test --workspace`; `rg 'GameState' crates/hokm-engine/src/bot` → empty.
  Done: the table prints per-pairing win rate with Wilson 95% CIs and, per level, declarer made-rate
  and mean bid; normal beats easy ≥0.60, hard beats normal ≥0.54, hard beats easy ≥0.65, every CI
  excludes 50%; `illegal = 0`, `no_declarer = 0`, `no_outcome = 0`; mean bid differs between levels
  (also asserted on one fixed observation, like Hokm's `ac26_*`); every bid comes from the engine's
  legal list; `BotObservation` still has no widow/discard/foreign-hand field; two runs print
  identical bytes; the 1000-deal test is `#[cfg_attr(debug_assertions, ignore)]` so
  `cargo test --workspace` stays quick.
  Green: the release gate above plus the debug workspace/clippy/fmt.

## Phase 4 — Quality

- [x] **T11 · Language, RTL, accessibility, keyboard, axe for every Shelem phase** — done
  2026-12-14, depends on T7, T8, T9.
  Gate: `pnpm e2e` 59/59 (60/60 after T12), `pnpm lint`, `pnpm build`, `pnpm test` 67, `cargo test --workspace` 105,
  clippy/fmt clean.
  Goal: the shipped a11y and i18n bar holds on auction, exchange, play, summary and end screen, in
  both languages, by keyboard alone.
  Files: `e2e/a11y.spec.ts`, `e2e/shelem.spec.ts`, `e2e/i18n.spec.ts`, `src/i18n/{en,fa}.ts`
  (audit), `src/components/**`, `src/styles/components.css`, `playwright.config.ts`.
  ACs: AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42.
  Verify: `pnpm e2e -- a11y shelem`; `pnpm lint && pnpm build && pnpm test`; `pnpm e2e`.
  Done: axe reports 0 WCAG 2.2 A/AA violations on auction, exchange, playing, summary, pause and
  end screen in en and fa (`e2e/a11y.spec.ts`), with no rule disabled beyond the shipped
  card-button subtree exclusion (and that exception is asserted directly by the name/target/focus
  checks and by the exchange's measured strip); every non-card control is ≥44×44 from its rendered
  rects; a keyboard-only 1200 match runs from the menu's Play and game picker through bid, pass,
  the four discards and Confirm, every card, Next hand and the end screen, with one Pause/Resume
  that proves the modal keeps focus for six Tabs (`AC-40`); Persian digits appear on the whole
  ladder, the exchange count, the header's bid and trick pair, the summary's four rows (equal to the
  engine's own halves) and the match score, while card ranks stay Latin and the score stays a
  `dir=ltr` / `unicode-bidi:isolate` island; switching back mid-summary re-labels the finished hand
  inside 1 s with the same hand number and scores; greyscale screenshots prove the passed seat's
  word, the best-bid holder's name, the declarer on the header, "Trump not set" with its shape, and
  Made/Failed with `data-made` — none of them colour-only. Announcements are covered by the
  `announce.ts` unit tests (your turn, forced opening, bid, pass, contract, discard confirmed,
  made/failed, slam) over the shipped live region.
  Three harness facts this task turned up: the forced opening can resolve the human's 100 without
  ever rendering the ladder (so a test that needs a human turn must retry a match); a pass by the
  last seat closes the auction in the same answer (the greyscale pass runs at real pacing); and
  every action must wait for the engine's answer before the panel is read or pressed again.
  Green: the full block, plus `pnpm e2e` 59/59 twice.

- [x] **T12 · Help rewrite in both languages** — done 2026-12-14 (fa native read open, see Done),
  depends on T9 (and reads T11's final strings).
  Gate: `pnpm e2e` 60/60, `pnpm lint`, `pnpm build`, `pnpm test` 67.
  Goal: the Shelem Help section describes the game the app now plays, in en and fa, and every new
  user-facing term is in the vocabulary table with the same words the UI uses.
  Files: `src/screens/Help.tsx`, `src/i18n/{en,fa}.ts`, `e2e/help.spec.ts`.
  ACs: AC-43, AC-44, AC-45.
  Verify: `pnpm e2e -- help`; `pnpm lint && pnpm test`; `rg 'help.shelem|حراج|زمین|اعلام‌کننده|پاس' src/i18n`.
  Done: the "coming soon" badge and its key are gone from both dictionaries and the index; the three
  bodies match behaviour item by item — bid as a floor, failed bid 0, the forced 100 when the three
  before the last seat pass, the discard as the first trick including its card points, slam 330, the
  1200 target with no in-app setting — and the doubling variant is absent or explicitly marked as
  not played here; vocabulary rows for حراج/زمین/اعلام‌کننده/پاس and the made/failed wording carry
  the exact UI translations; every rule sentence traces to `research/card-games-rules.md` or an AC,
  nothing is invented.
  Result: `help.shelem.*` bodies rewritten in en and fa (bid as a floor, failed bid 0, opponents keep
  what they made, the discard as the first trick with its points, the forced 100, slam 330 /
  opponents 0, 1200 fixed in this app, the doubled variant "not played here"); `help.shelem.comingSoon`
  gone from both dictionaries, `Help.tsx` and the dead `.help__badge` rule gone with it; five new
  vocabulary rows (حراج، زمین، اعلام‌کننده، پاس، رسید/نرسید) with the same words the board uses. The
  auction's fa name was «مزایده» while the table and Help said «حراج» — the panel title and its live
  announcement now say «حراج», so one thing has one name (AC-45). `e2e/help.spec.ts` asserts the
  Shelem bodies by the number or word that carries each rule in both languages (and that the target
  is not described as configurable), the five vocabulary rows term-by-term, and the absence of the
  badge in both locales. **Open: the fa prose still needs the user's native read before the branch is
  done** — the same carry-over as Hokm's Help prose; recorded with T14.
  Green: the full block, plus `pnpm e2e -- help` 6/6.

## Phase 5 — Verification and release evidence

- [x] **T13 · Final verification sweep + step report** — done 2026-12-14, merged as `5c2be1f`
  (PR #1), depends on T5, T9, T10, T11, T12.
  Goal: one command block reproduces every green gate on the frozen tree, the report states what is
  verified here versus deferred, and the device script is ready.
  Files: `reports/02-shelem-v1.md` plus any fix the sweep surfaces.
  ACs: AC-2, AC-34 (static half), AC-35 (static half), AC-36 (static half), and all automated
  halves.
  Verify (one block):
  `cargo test --workspace && cargo clippy --workspace --all-targets -- -D warnings && cargo fmt --all --check`;
  `cargo test --test contract_fixture`; `cargo test --release --test shelem_bots_ac`;
  `cargo run --release --bin sim -- --game shelem --deals 1000 --seed 42 --pairings easy:normal,normal:hard,easy:hard` twice + `diff`;
  `pnpm lint && pnpm build && pnpm test && pnpm e2e`;
  `pnpm tauri android build --debug --apk --target aarch64`;
  `pnpm tauri android build --apk --target aarch64` (release APK, untracked keystore);
  bundle audit (`rg` for the dev bridge/http/analytics/remote fonts in `dist/`).
  Done: the report lists exact counts (cargo tests, vitest, e2e per project), the sim table with its
  CIs and the two-run diff hash, the fixture comparison result, APK size/permissions/manifest, the
  bundle audit, and a numbered device checklist for T14; every gate in the block is green in one
  run, or the report says which one is not and why (no unverified claim).
  Green: this task *is* the gate.

### T13 review outcome (2026-12-14)

`code-qa` PASS on all seven gates; `reviewer` PASS (0 blockers, 0 majors) — `reviews/shelem-v1-review.md`.
Fixed on the branch: the `Session::bot_turn` comment that said an auction offers nothing, the two AC
citations in `api.rs` (AC-32, not AC-25/AC-30), the fresh-match guard in `announce.ts` (hand 1 + seq 0,
which named Hokm's opening phase), and the auction→exchange focus hand-off (AC-40: the first card is
focused when the exchange opens, so the keyboard player does not Tab the whole board; `tabTo` in the
a11y spec now honours a focus a panel already placed instead of walking off it). The report stopped
claiming the sim's `no_decl`/`no_out` columns as evidence: they cannot be non-zero today.

**Deferred to a follow-up step (bot strength, not correctness — each needs a fresh 1000-deal
calibration, which is T10's gate and would otherwise be re-opened on a frozen branch):**
- `discard_choice` scores by card points only, so it can shed three cards of the suit it just named
  trump instead of keeping suit tops (plan D8 wording).
- hard's `unseen_cards` still contains the declarer's own four discards, so its belief state is wrong
  for exactly the seat that has to judge the contract. The fix needs a field on `BotObservation`, which
  T10 asserts it does not have; that invariant is the thing to re-decide first.
- hard's rollout maximises tricks, not points, where D8 promised points over tricks.
- `finish_hand` returning `Result` so the sim's two zero-columns mean something.
- the declarer's first lead does not take focus after the discard is confirmed.

## Phase 6 — User UAT (user, not a developer task)

- [ ] **T14 · On-device UAT on a real arm64 phone** — depends on T13.
  Goal: verify what cannot be verified on this machine.
  Steps: install the T13 release APK (`adb install -r`); AC-34 airplane mode, launch to match end
  with no failure; AC-35 `adb shell settings put system screen_off_timeout 15000`, leave an auction
  and a hand untouched 5 min (screen on), `adb shell dumpsys window | rg -i keepScreenOn` while
  live and gone after menu/background; AC-32 time ten consecutive bot bids/plays (350 ms–1.5 s) and
  confirm the human's turn is never skipped; AC-6/AC-40/AC-41 TalkBack through an auction, the
  forced 100, a discard and a failed hand (no hidden card named); AC-15 tap a bid on the real
  screen; AC-36 visit auction, 16-card exchange, play, summary and end screen at 360×640 with no
  scrolling; AC-18 trump-not-set → trump; AC-42 grayscale check; AC-26/AC-28 play to the end and
  use Play again and Menu; AC-19 watch a bot-declared hand.
  ACs: AC-6, AC-14, AC-15, AC-18, AC-19, AC-26, AC-28, AC-30/32, AC-34, AC-35, AC-36, AC-40, AC-41,
  AC-42.
  Done: user sign-off per AC, or findings returned to the active task (Gate 5).

---

## Definition of done for the branch (`feat/shelem`)

1. **Every gate green in one run**, from the branch head:
   `cargo test --workspace` ·
   `cargo clippy --workspace --all-targets -- -D warnings` ·
   `cargo fmt --all --check` ·
   `cargo test --test contract_fixture` (compare, not regenerate) ·
   `pnpm lint && pnpm build && pnpm test` ·
   `pnpm e2e` (all projects: the shipped Hokm specs unchanged, `shelem`, `a11y`, `wake`).
2. **The release bot gate met**: `cargo test --release --test shelem_bots_ac` and the sim command
   run twice with `diff` empty, thresholds 0.60 / 0.54 / 0.65, every Wilson CI excluding 50%,
   `illegal = no_declarer = no_outcome = 0`, mean bid differing by level.
3. **One fixture, honest**: `contract/fixture.json` was last written by `UPDATE_FIXTURE=1` and is
   byte-identical on a plain run; `contract.test.ts` pins both games and every new shape.
4. **E2E added** (and named in the report): `e2e/shelem.spec.ts` — menu picker/last-played (AC-1),
   Hokm untouched (AC-2/3), resume across a game switch + new match (AC-4), a full auction with the
   forced 100 by keyboard (AC-8–15), the 16-card discard and trump-not-set (AC-6/7/16–19), a full
   1200 match with summary arithmetic and Play again (AC-24–28); `e2e/a11y.spec.ts` — axe 0 and
   grayscale/keyboard on every Shelem phase in en and fa (AC-37–42).
5. **One wire change, reviewed**: the plan's D2 delta table is the complete Hokm-visible contract
   change; nothing else in `core/`, `hokm/` rules, bots or copy moved (AC-2).
6. **Docs**: `reports/02-shelem-v1.md` written with measured evidence and the T14 checklist;
   `specs/shelem/plan.md` and this file updated where reality diverged (living documents, no
   silent drift); no stray markdown outside `specs/`, `agent/`, `reports/`.
7. **No new dependency, no raster asset, tokens only**; `dist/` has no dev bridge, no network call,
   no remote font; the manifest is permission-free and portrait.
8. **PR and merge**: push `feat/shelem`, `gh pr create --base main`; CI (`release.yml` → verify) must
   be green — it runs lint/build/test/cargo/clippy/fmt, not e2e or the release sim, whose logs are
   in the report; the release APK for T14 is built locally with the existing untracked
   `~/.varagh-uat` keystore (same key, or updates need an uninstall). Merge only with user
   approval after the UAT script is handed over; merging to `main` publishes the signed APK, so
   UAT findings are fixed before the merge, not after.
