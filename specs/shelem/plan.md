# Shelem v1 — architecture, contracts, build order

Gate 1 input: `specs/shelem/spec.md` (AC-1…AC-45, §0 the five user decisions, §5 constraints,
§6 A1–A17, §7 backlog sketch). Rules source: the app's own Help text and
`research/card-games-rules.md` §Shelem. This document is binding for implementation; it changes no
AC. Where it *interprets* an AC (or resolves something the AC does not settle), the interpretation
is listed in §5 and must be signed off at Gate 2 — never adopted silently.

Shipped base it extends: `agent/01-step-hokm-v1/instructions.md` and `tasks.md` (Hokm v1, 69 crate
tests, 61 vitest, 30 Playwright, release sim). The Hokm suites are the regression guard (AC-2).

## 1. Objective & Context

Add a complete, playable Shelem match beside the shipped Hokm, on the same table: a second rules
module in the existing engine crate over the shared trick core, one extended typed contract with a
`game` discriminant, a Game picker on the existing menu, auction and discard surfaces in the
shipped prompt slot, layered bidding on the shipped bot stack, one fixture pinning both games, and
a Help section that describes what the app actually does.

Approach in five lines: engine first (module, auction, exchange, scoring — one wire change up
front); then the menu picker and the three new surfaces (auction, discard/trump, header/summary/end)
with each string landing in both dictionaries in the same commit; the bot ladder and its release
sim built in parallel with the UI; then the accessibility/language sweep and the Help rewrite; one
verification report and the user's device pass. Hokm is not redesigned — its phases, rules, bots,
copy and tests stay as shipped, and the only Hokm edits are the mechanical ones the shared contract
forces (D2).

Local reality is unchanged from the Hokm step: no emulator, no device, no `webkit2gtk-4.1`. The
verifiable surfaces are `cargo test/clippy/fmt`, the release sim, `vitest`, Playwright against the
Vite dev server over the dev bridge, and an Android APK **compile**. Every device-runtime AC stays
a user UAT item (T14), not a developer claim.

## 2. Architecture & Algorithm

### D1 — A second game without forking the crate

Options: (a) make the engine generic over a `GameRules`/`State<S>` trait and re-express Hokm through
it; (b) a sibling `shelem/` module beside `hokm/`, both over `core/`, dispatched by one `Session`
enum; (c) a second engine crate (or a second binary).

**Pick (b).** The crate already has the shared half extracted: `core/` (card, seat, deck,
follow-suit, trick resolution, anticlockwise order) carries no game knowledge, and `rng.rs`,
`bot/` and the `Engine::handle` contract are game-agnostic. Shelem needs a different *phase
machine* (auction → exchange → play with 13 tricks including the discard trick) and different
scoring, so its state is genuinely different code, not a flag. (a) rewrites the shipped
`GameState`, its 69 tests and its bot drivers to serve one new game — the largest possible AC-2
risk for no reduction in total code; (c) duplicates the crate, the Cargo workspace member, the
Tauri wrapper and the dev bridge, and the spec's §5 says "a module beside the shipped Hokm module".
`core/` is frozen: `rg 'crate::hokm' crates/hokm-engine/src/core` stays empty, and the same grep on
`src/shelem/` is added (a Shelem rule may not reach into Hokm's rules either).

```rust
// crates/hokm-engine/src/lib.rs
pub mod shelem;                                  // rules built on core, no hokm imports
pub const MATCH_TARGET: u8 = 7;                  // Hokm, unchanged (AC-2)
pub const SHELEM_MATCH_TARGET: u16 = 1200;       // AC-27: one constant, no in-app setting

// src/api.rs — the one dispatch point; the Tauri command and the dev bridge are untouched
pub(crate) enum Session { Hokm(hokm::GameState), Shelem(shelem::GameState) }
pub struct Engine { session: Option<Session> }
// StartMatch { game, .. } replaces the session; Act/View/BotTurn dispatch to it.
```

`shelem/` layout mirrors the Hokm module's shape: `deal.rs` (12 in batches of 4 + the widow),
`auction.rs` (legal sets, turn order, forced opening, declarer), `state.rs` (the phase machine and
the ledger), `scoring.rs` (pure hand scoring), `view.rs` (`view(seat)` / `observe(seat)`), `mod.rs`.

### D2 — One wire contract, one discriminant

Options: (a) a tagged union `MatchView = Hokm(HokmView) | Shelem(ShelemView)` with per-game
requests; (b) one `MatchView` carrying `game: Game` plus optional Shelem sub-views; (c) separate
engines behind separate commands.

**Pick (b).** The UI is one board (AC-3), the fixture is one artifact, and the shipped command
surface is one `engine_request(Request) -> Response` — a union would fork `src/ipc/types.ts`,
`contract.test.ts`'s key pin and every render path, for a view whose common 80% (seq, phase, turn,
trick, hand, counts, tricks, scores, summary, winner) is genuinely common. (c) needs a second
bridge route and leaves two contract pins; rejected. The delta is deliberately small and is the
*only* Hokm-visible contract change in this release:

| Wire change | Shape | Why |
|---|---|---|
| `Game` | `"hokm" \| "shelem"` | `StartMatch` must select; the view must say which game it is |
| `Phase` | `+ "auction"`, `+ "discard"` | Shelem's phases are distinct UI phases; Hokm never emits them |
| `Request::StartMatch` | `+ game: Game` | One start path, one idempotency story |
| `Action` | `+ {type:"bid",amount}`, `+ {type:"pass"}`, `+ {type:"discard",cards:[Card;4]}` | Actor still never on the wire; the fixed array makes 3 or 5 cards unrepresentable |
| `EngineError` | `+ "illegal_bid"` | AC-9's refusals get a typed answer the UI can translate |
| `MatchView.game` | `Game` | Renderer picks the game's surfaces, not a rule |
| `MatchView.target`, `scores` | `u16` | 1200 does not fit `u8`; Hokm's 7 is a cast, its rule is untouched |
| `MatchView.hakem` | `Option<Seat>` | Hokm-only role; Shelem has a declarer, not a hâkem |
| `MatchView.auction` | `Option<AuctionView>` | Present `auction` → `hand_complete`; the header needs declarer+bid all hand (AC-24) |
| `MatchView.legal` | unchanged type | Playable in `playing`; the 16 selectable cards in `discard`; empty otherwise (AC-7/16) |
| `AuctionView` | `{high: Option<Bid>, bids: [Option<u16>;4], passed: [bool;4], legal_bids: Vec<u16>, may_pass: bool, declarer: Option<Seat>}` | AC-8's "every seat's action", AC-10's passed seats, AC-12's forced opener, AC-13's no-stall guarantee |
| `Bid` | `{seat, amount}` | Holder and value in one typed pair |
| `HandSummary` | `points: [u16;2]`, `next_hakem: Option<Seat>`, `+ shelem: Option<ShelemHand>` | 330/1200 need u16; rotation is Hokm-only |
| `ShelemHand` | `{declarer, bid, card_points: [u16;2], trick_points: [u16;2], made: bool, slam: bool}` | AC-25's full breakdown and AC-23's named slam |
| `BotObservation` | `+ auction: Option<&'a AuctionView>` | Bidding needs the public auction; the widow is still unrepresentable (D3) |

`AuctionView.bids` is the per-seat last value offered (display), `passed` is finality (AC-10),
`high` is the engine's own answer so the UI never derives the auction state, and `legal_bids` is
the complete legal set (AC-9's "exactly"). `may_pass = false` only for the fourth seat when three
passed with no bid (AC-12). During `playing`/`hand_complete`, `auction` keeps `high` (the winning
bid) and `declarer` so AC-24's header has one source.

`legal` reused for discard selection keeps the purity gate honest: the UI can only make selected
cards tappable from the engine's list; a non-held card is refused by the engine, and 3/5 is not
expressible in the action type. The selection count itself is client state (D7).

TypeScript: `src/ipc/types.ts` is hand-edited to the same shape (string enums,
`AuctionView | null`, `ShelemHand | null`, widened numbers stay `number`); `REQUESTS` unchanged,
`ACTIONS`/`PHASES` gain their values, a new `GAMES` list is exported for the runtime domain check.
The only Hokm UI edit the delta forces is one guard where `Match.tsx` renders
`summary.next_hakem` (now optional); `view.hakem === position` already compiles against
`Seat | null` and keeps its meaning.

### D3 — Hidden information: the widow and the discard never exist on the wire

Options: (a) a `widow` field on the view, hidden by convention; (b) no field at all — the widow and
the discarded cards live only inside `shelem::GameState`, and every view/observation is built by
one function; (c) trust the renderer.

**Pick (b).** Same reasoning as shipped D3, one card group further: a field that does not exist
cannot be read by a renderer, an AT tree, DevTools or a policy. Construction rules:

- `widow: [Card; 4]` and `discarded: [Card; 4]` are private state; `view` fills `your_hand` from
  the seat's hand only (after pickup the declarer's 16 legitimately include the widow cards) and
  `hand_counts` from hand lengths.
- `last_trick`/`played` never contain the discarded cards: they were not played, and AC-17's
  scoring is carried by the ledger and by `ShelemHand.card_points` (a number, not a card).
- `observe(seat)` exposes `hand` + the public `auction` + played cards/trick/counts/scores. It has
  no field that could hold the widow, the discard or another hand, and no policy signature accepts
  a `GameState`.
- Tests: (1) a crate-internal test that knows seed S's widow and asserts those four cards appear in
  no seat's view during `auction` and in no observation for a non-declarer; (2) after the discard,
  the four discarded cards appear in no view/observation for the rest of the hand; (3) the existing
  `ac31_*` serialization test is extended to the Shelem phases; (4) `rg 'GameState' .../bot` stays
  empty. The summary carries only points.
- The discard's 5 trick points are visible (AC-17) through `tricks_won` and the score rows, never
  through a card.

### D4 — Shelem state machine, exchange and scoring

```
Deal(12×4 + widow 4) → Auction ─3 passes or 165→ Exchange (declarer holds 16)
Exchange ─Discard{4}→ Playing ─13th trick→ HandComplete ─BeginNextHand→ next Deal
                       any hand whose scoring reaches the target → MatchComplete
```

- **Deal (AC-5, A2):** one shuffle per hand (`deck_for(seed, hand_no)` subdivision, as Hokm);
  batches of 4 anticlockwise from the dealer, then the last 4 form the widow. Every card in exactly
  one place at every point; asserted over seeded deals.
- **Auction (AC-8–13, A3/A4):** first actor = dealer.next(); legal set = `pass` plus multiples of 5
  strictly above the best (from 100 when none) in `100..=165`; a pass is final and that seat is
  never asked again; ends on the third pass or immediately at 165; declarer = best-bid holder. If
  three seats have passed with no bid, the last unpassed seat has `may_pass = false` and legal set
  `{100,105,…,165}` — no redeal, no dead hand (user decision §0.1).
- **Exchange (AC-16, A5/A10):** at auction close the widow joins the declarer's hand (16); the
  declarer must play `Discard { cards: [Card; 4] }` of cards it holds. On confirm: remove them, add
  the discard as the team's **first trick** (`tricks_won[declarer_team] += 1`) and its card points
  to the ledger; `current = declarer`; trump stays unset. A bot declarer drives the same action
  through `bot_turn` (AC-19) — no auto-mutation inside `act`, so idempotency and the sim hold.
- **Play (AC-18/20):** the first card led this hand sets `trump = Some(card.suit)`; thereafter all
  legality and trick resolution is `core::trick`, unchanged (follow suit if able, highest trump
  else highest of the led suit, winner leads). 12 played tricks + the discard trick = 13; the hand
  ends after the 13th. No early end at 7 (that is Hokm).
- **Scoring (AC-21/22/23, A6/A7):** per team `raw = card_points + 5 × tricks_won` (13 tricks in
  total, so `raw_A + raw_B = 165` always). Declarer team: if it won all 13 tricks → `330`, opponents
  `0`; else if `raw ≥ bid` → `raw`; else `0`. Opponents always keep their `raw`. The bid is a floor
  and never a bonus; there is no doubling in v1.
- **Rotation (A2):** the dealer moves one seat anticlockwise every hand; no role is retained. The
  next hand's auction starts at the new dealer's next seat.
- **Match end (AC-26/27):** after scoring a hand, if either total ≥ `SHELEM_MATCH_TARGET` the match
  ends; if both crossed on that hand the higher total wins (equal-total tie in §5, item 6). No
  further hand starts; `last_hand` survives for the end screen (`MatchEnd` already reads it).
  `with_target(seed, difficulty, target)` is the test hook, exactly as Hokm's (AC-27's "change only
  the value" test builds a 100-point match).

### D5 — One typed fixture, extended not duplicated

Options: (a) a second `contract/fixture-shelem.json`; (b) extend `contract/fixture.json` with a
second scripted session in the same array; (c) codegen (`tauri-specta`).

**Pick (b).** The pin's value is that one committed file is what the binary emits and what the TS
mirror is asserted against; two files double the regeneration ritual and let one drift. The
existing `tests/contract_fixture.rs` already walks a scripted match and writes `Step { request,
response }`; it gains, after the Hokm walk, a `start_match { game: "shelem" }` session that covers:
an auction with a bid, a pass, a raise, the **forced opener** (`may_pass: false`, legal from 100)
and the declarer; a `discard` with four cards (the JSON array length is four — the pin also proves
3/5 is not representable); a lead that sets trump; enough play to complete a trick; a hand end with
a `shelem` summary. Honesty rules unchanged: default run **compares** and fails on any diff;
`UPDATE_FIXTURE=1` writes; the TS test asserts the exact key list of every object, the enum domain
(`GAMES`, new `PHASES`/`ACTIONS`, `illegal_bid`) and the presence of every new action. The Hokm
steps stay byte-identical except the mechanical widening (`game`, `target`/`scores` width) — that
diff is reviewed once, in T1, then frozen.

### D6 — Game selection, last played, and resume

Options: (a) a separate menu per game / separate routes; (b) one Game segmented control beside
difficulty on the shipped menu, one board and one `useMatch`; (c) reload the page on a game change.

**Pick (b).** AC-3 wants one visual language, AC-4 wants one live match and Resume to survive a
choice change, and A11/A12 keep settings shared. The control copies the difficulty control's
pattern (44 px options, `aria-pressed`, group label), adds `menu.game` + `game.hokm`/`game.shelem`
in both dictionaries, and reads/writes the shipped guarded-`localStorage` pattern under
`varagh.game`. The **mark** is "played most recently": the stored value is written when a match
starts, and the picker's initial selection is that value (default Hokm). `Menu` keeps its exact
resume semantics (`live = view !== null && phase !== 'match_complete'`): primary = Resume when
live, secondary = New match (starts the *selected* game from zero), otherwise primary = Play.
`useMatch.start(game, difficulty)` carries the game into `start_match`; nothing else in the hook
changes. A game selection with a live match never touches the engine.

### D7 — The Shelem surfaces on the shipped board

Options: (a) dedicated screens per phase; (b) the shipped `Table` with the existing `prompt` slot
and the shipped panel/sheet patterns; (c) a modal sheet for bidding and discard.

**Pick (b).** The `prompt` slot already hosts the trump chooser and the hand summary with the
shipped panel chrome (`.trump-choose` / `.hand-panel`, tokens only, above the hand, summary waits
for the trick hold). New surfaces reuse that slot and those patterns; nothing gets a new visual
language. (c) hides the auction behind a sheet on a 360 px screen and breaks AC-8's "always
visible" reading; (a) forks the board AC-3 forbids.

- **Auction panel (AC-8–15):** title; turn line; best bid + holder; a compact per-seat action row
  (value or "passed", each with a word — never colour alone); the legal-value grid plus Pass. A
  6-column × 44 px grid with 4 px gaps is 284 px wide and 3 rows tall (140 px) in the 328 px
  content width, so the opening grid (14 values only at the start/forced open) fits without
  scrolling on 360×640; fewer legal values means fewer buttons. Buttons are named
  "Bid 100"…"Bid 165" via one template + `formatNumber`, focus moves into the panel on the human's
  turn (AC-14), and the new-high-bid/turn sentences go to the existing polite status region.
  Forced opening (AC-12): `may_pass === false` renders one short explanatory line, Pass disabled
  with `aria-describedby` naming the line, and the `legal_bids[0]` (100) focused.
- **Discard exchange (AC-7/16):** the 16-card hand cannot be one row at 360 px — 24 × 15 + 56 =
  416 px, so AC-7's ≥24 px floor is arithmetically unreachable in a single fan (item 7 in §5).
  The discard surface is two rows of 8: 56 px cards stepping 40 px (each exposes 40 px, all fully
  exposed and selectable), which satisfies AC-7's floor and the shipped hand-rail exception. A
  selected card lifts 4 px, gets a check badge and `aria-pressed` — **not** gold (the brief reserves
  gold for turn/trump/won trick). Confirm shows the count ("3 of 4 selected"), is unavailable until
  exactly 4 (a mirror of the fixed-size action, documented), Undo clears; the 12-card fan returns
  after confirm. Selection state is component state; cards pressable are `view.legal`.
- **Trump (AC-18):** before the first lead the pill slot carries a dashed-suit shape plus "Trump
  not set" text; after the lead the shipped gold pill with glyph + word.
- **Header (AC-24):** the title slot gains a second line for Shelem — declarer + bid + both teams'
  trick counts (tabular, numbers only, no second scoreboard). `Header.title`/`Table.title` widen to
  `ReactNode`; the Hokm title is unchanged.
- **Summary/end (AC-25/26/28):** `HandSummaryPanel` gains a Shelem branch with the full rows
  (tricks, card points, trick points, hand score, bid, declarer, made/failed, slam) rendered with
  the existing `[our, their]` order and `formatScore`; `MatchEnd` is reused unchanged except the
  replay call (`start(view.game, view.difficulty)`); Play again starts a fresh 0–0 match with a new
  shuffle, Menu leaves no live match (the shipped menu behaviour already does this).
- **Session wiring:** `keepAwake`'s `LIVE_PHASES` gains `auction`/`discard` (AC-35); `useMatch`'s
  turn-phase predicate and bot loop cover auction/discard so a bot declarer's bid, pass, discard
  and lead arrive with their `think_ms`; the hold's "summary waits" rule is phase-agnostic and
  stays. `Table` gains `data-phase` beside `data-seq` as a test hook (not content).

### D8 — Bots that bid: one estimator, three aggressions

Options: (a) three fully separate bid policies plus a shared helper; (b) `BotPolicy` gains `bid`
and `discard`, with one shared strength module and per-level mappings; (c) one bidder for all
levels (rejected: AC-30 requires levels to bid differently and Gate-1 §0.3 chose "both").

**Pick (b).** Card play is already layered; bidding is the missing half. `bot/strength.rs` derives
an integer-only estimate from the 12-card hand (card points; top-card and length quick tricks; no
trump is known at bid time). `BotPolicy` gains
`bid(&self, obs, legal_bids: &[u16], may_pass: bool, rng) -> BidChoice` and
`discard(&self, obs) -> [Card; 4]`; Easy/Normal/Hard each map the estimate to a target with their
own (base, slope, pass threshold, noise), choose the nearest legal value **from the engine's
list**, and use only public auction facts (their position, partner's bid, how many have passed).
Hard also honours the contract in play (values points over tricks when its side must reach the
bid). All levels share one `discard` helper (four least valuable, keeping suit tops) — the levels
differ in bidding and play, which is what AC-30 measures. The engine offers only legal options,
so an illegal bid is unrepresentable; the sim's counters prove it (AC-29). `bot_turn` dispatches by
phase and keeps the derived `Rng` so a repeated poll returns the same move (AC-33).

Statistic (AC-30): `bin/sim.rs` gains `--game shelem` (default `hokm`, so the shipped command and
its table are unchanged). Each deal is one hand, levels per team, played twice with sides swapped;
columns: pairing, games, wins, rate + Wilson 95% CI per level, `illegal`, `no_declarer`,
`no_outcome`, `made_rate` and `mean_bid` per level, `deal_hash`. Thresholds: normal:easy ≥ 0.60,
hard:normal ≥ 0.54, hard:easy ≥ 0.65, every CI excluding 50%. Two runs diff empty. The 1000-deal
test is release-only (`#[cfg_attr(debug_assertions, ignore)]`), as the Hokm gate already is.

### D9 — Language, digits, RTL, accessibility (new phases)

One dictionary, no per-game strings: every key added by a UI task lands in `en.ts` and `fa.ts` in
the same commit (`fa: Dict = typeof en` is the parity check; `check-i18n.mjs` catches empty values,
unknown keys and physical CSS). New keys: `game.*`, `menu.game`, `auction.*`, `discard.*`,
`trump.unset`, `summary.shelem.*`, `announce.*` sentences. All UI numbers go through
`formatNumber`/`formatScore` (Persian digits in fa); card ranks stay Latin (unchanged rule). The bid
grid and the summary's number columns are bidi-isolated (`dir="ltr"`), like the score island, so
100…165 and `۳۳۰` do not reverse inside RTL.

Panels use logical properties only (the i18n gate enforces it), so auction/discard/summary mirror
with the page while card faces, the trick pile geometry and the score island do not. The
announcement module gains the phase sentences (turn, new high bid, forced minimum bid + why,
declarer and bid, discard confirmed, made/failed, slam), each derived in render with the active
locale so a mid-auction switch re-says it (AC-37/41). No sentence names a hidden card.

a11y bar unchanged: ≥44 px controls (the measured hand-rail exception covers the 16-card grid at
40 px exposure), text/shape for every meaning (declarer, best bid, passed, trump-not-set,
made/failed), keyboard operation for bid/pass, four discards + confirm/undo, play and the summary,
focus ring and modal behaviour as shipped, axe 0 on every Shelem phase in both locales with only
the shipped card-button `label-content-name-mismatch` exclusion.

Help (AC-43/44/45): remove the "coming soon" badge and key; rewrite the three Shelem bodies to the
shipped behaviour (bid floor, failed bid 0, discard = first trick including its card points, forced
100 when the three before the last seat pass, slam 330, target 1200, doubling **absent** or
explicitly marked "not played in this app"); add vocabulary rows for حراج (bidding), زمین (widow),
اعلام‌کننده (declarer), پاس (pass) and the made/failed wording, in both dictionaries, using the
exact words the UI shows. The fa prose needs the user's native read before the branch is done (the
Hokm step's carry-over, now on new text).

### D10 — Testing strategy and what cannot be verified here

Two surfaces, as shipped, plus the sim:

1. **Rust** — one `#[test]` per rule (AC-named), seeded loops instead of property crates:
   `tests/shelem_rules_ac.rs` (deal, auction, forced open, exchange, trump, 13-trick ledger,
   scoring, summary, target, both-over tie), module unit tests for the scoring function (165
   invariant, 0 on a failed bid, 330 slam, 30-point discard example), and `tests/shelem_bots_ac.rs`
   for the release gate. 13-trick/slam and both 0-award branches are asserted on the scoring
   function/ledger with a constructed state, because random legal play never slams (the Hokm T8
   precedent).
2. **TS** — `vitest`: contract fixture pin (extended), dictionary parity/no-empty, `formatScore`
   with Shelem numbers, summary arithmetic from a serialized fixture summary.
3. **Playwright** — `e2e/shelem.spec.ts` owns `/__engine3` (one more `devBridge('/__engine3')` line,
   the established isolation pattern) and plays a real 1200-point match with `?think=0`, including
   winning the auction by keyboard, a forced opening, the 16-card discard, a summary whose rows
   are added and compared with the scoreboard delta, the end screen and Play again. `a11y.spec.ts`
   gains a scan of each Shelem phase in en and fa. `shell`/`i18n` specs gain the Game control.
   Hokm specs stay unchanged and green (AC-2).
4. **Sim** — `cargo run --release --bin sim -- --game shelem …` twice + `diff`; the release
   `shelem_bots_ac` test.

Cannot be verified on this machine, by construction: Android runtime (offline match, wakelock
release/background, TalkBack/VoiceOver, cold start, real touch), and the physical screen fit. Their
static halves are still built and checked (phase list, ARIA/live regions, 40/44 px rects, the
portrait manifest, the permission-free manifest); T14 is the user's numbered checklist.

### D11 — Top risks

1. **The strength ladder is the tight one.** Hokm's heuristic hard failed 0.54 until a lookahead was
   added; Shelem adds bid variance on top. Mitigation: the sim lands with the bidding work (T10),
   thresholds are tuned against the printed table inside that task, hard plays to its contract and
   uses the auction (public info only) before any weight change; if hard-vs-normal plateaus, add
   contract-aware play selection, never a spec change. Honest failure is reported, as it was for
   Hokm.
2. **The shared-contract widening could disturb Hokm silently.** One deliberate commit (T1) carries
   every wire change, the fixture regen and the mechanical Hokm test literals (`u16::from`);
   `contract.test.ts` asserts exact key lists, and all Hokm e2e specs must pass unchanged in the
   same task. The delta table in D2 is the cap: any field not on it needs a plan update.
3. **360×640 fit of the new surfaces.** The auction grid and the 16-card grid are dimensioned above;
   mitigation: e2e measures overflow, target sizes and card rects on the smallest profile in T7/T8,
   with no scrolling allowed; if the opening grid still does not fit, the panel collapses to a
   value list at the same tap count — not a smaller target or a second screen.
4. **Hidden-card leak by convenience** ("add the widow to the view for the summary"). Mitigation:
   the type simply has no field (D3), crate-internal absence tests, `rg 'GameState' src/bot` and
   `rg 'crate::hokm' src/shelem` gates, plus one reviewer checklist line naming AC-6/AC-31.
5. **Language/announcement regressions** on a phase the shipped hooks did not know: a mid-auction
   switch, a forced bid, a made/failed line. Mitigation: announcement sentences are unit-tested in
   both locales, the a11y spec switches locale mid-auction and resumes, and the status-region
   pattern is reused rather than re-invented.
6. **Fixture/e2e cost of a 1200 match.** A full match at `?think=0` is budgeted at 240 s in its own
   serial project; if it proves variable on the CI-class machine, the documented fallback is a
   dev-only `?seed=` hook on `start_match` (the shipped `?think=0` precedent), never a smaller
   target in the product.
7. Secondary: fa text expansion in the auction panel (screenshots in both locales), the "gold means
   exactly one thing" rule when marking the declarer (text + shape, D7), and Android toolchain risk
   inherited from the shipped step (unchanged; only a compile gate here).

## 3. Target Files

Rust — new:
- `crates/hokm-engine/src/shelem/{mod,deal,auction,state,scoring,view}.rs` — the game (D1/D4).
- `crates/hokm-engine/src/bot/{strength,bid}.rs` — shared estimate + per-level bid mapping (D8).
- `crates/hokm-engine/tests/shelem_rules_ac.rs`, `crates/hokm-engine/tests/shelem_bots_ac.rs`.

Rust — changed:
- `crates/hokm-engine/src/lib.rs` — module, `SHELEM_MATCH_TARGET`, `MATCH_TARGET` untouched.
- `crates/hokm-engine/src/api.rs` — the D2 delta, `Session` dispatch, Shelem `bot_turn`.
- `crates/hokm-engine/src/bot/{mod,easy,normal,hard}.rs` — trait methods + level mappings.
- `crates/hokm-engine/src/bin/sim.rs` — `--game shelem`, the new columns.
- `crates/hokm-engine/src/hokm/view.rs` — only the casts the widened view forces.
- `crates/hokm-engine/tests/{contract_fixture.rs,rules_ac.rs}` — fixture steps; Hokm literals.
- `contract/fixture.json` — regenerated by `UPDATE_FIXTURE=1`.

Rust — deliberately untouched: `core/**`, `hokm/{state,deal,scoring,rotation}.rs`, `rng.rs`,
`src/bin/devbridge.rs`, `src-tauri/**` (one command, one wrapper, unchanged).

Frontend — new:
- `src/components/AuctionPanel.tsx`, `src/components/DiscardPanel.tsx`.
- `src/test/shelem.test.ts` (summary arithmetic, announcement sentences, bid formatting).
- `e2e/shelem.spec.ts` (own bridge).

Frontend — changed:
- `src/ipc/types.ts`, `src/test/contract.test.ts` — the mirror and the pin.
- `src/game/{useMatch,announce,keepAwake}.ts` — game in `start`, new phases, sentences, live phases.
- `src/screens/{Menu,Match,MatchEnd,Help}.tsx` — picker, phase dispatch/header, replay, Help body.
- `src/components/{Table,Header,HandRail,HandSummaryPanel}.tsx` — `ReactNode` title, phase hook,
  select mode, Shelem summary rows.
- `src/styles/components.css` — the two panels, the 2×8 grid, the header's second line (tokens only).
- `src/i18n/{en,fa}.ts` — every key, both dictionaries.
- `vite.config.ts` (`/__engine3`), `playwright.config.ts` (shelem project).
- `e2e/{a11y,shell,i18n,help}.spec.ts` — scans, menu control, Help assertions.

Docs: `reports/02-shelem-v1.md` (T13); `specs/shelem/{plan.md,tasks.md}` stay the living record.

## 4. Verification Criteria

Automated — green at every task boundary and at T13:

- [ ] `cargo test --workspace` green; `cargo test -- --list | rg ac` maps an AC-named test for
  every engine AC (5–13, 16–33).
- [ ] `cargo clippy --workspace --all-targets -- -D warnings` and `cargo fmt --all --check` clean.
- [ ] `rg 'crate::hokm' crates/hokm-engine/src/core` and `…/src/shelem` both empty;
  `rg 'GameState' crates/hokm-engine/src/bot` empty.
- [ ] `cargo test --test contract_fixture` compares clean; regenerating with
  `UPDATE_FIXTURE=1 cargo test --test contract_fixture` is byte-identical (no drift absorbed).
- [ ] `pnpm lint && pnpm build && pnpm test` green — eslint, the purity gate, the i18n gate
  (parity/empty/unknown keys/logical CSS), `tsc --noEmit`, the production bundle, the extended
  contract pin, the announcement/format tests.
- [ ] `pnpm e2e` green — Hokm specs unchanged (AC-2), the Shelem spec's full 1200 match, the forced
  opening, the auction/discard keyboard path, the summary arithmetic, the end screen + Play again,
  and `a11y`'s axe 0 on every Shelem phase in en and fa (only the shipped card-button exclusion).
- [ ] `cargo run --release --bin sim -- --game shelem --deals 1000 --seed 42
  --pairings easy:normal,normal:hard,easy:hard` prints the ladder at ≥0.60 / ≥0.54 / ≥0.65 with
  every Wilson CI excluding 50%, `illegal = 0`, `no_declarer = 0`, level-different `mean_bid`, and
  two runs are byte-identical (`diff` empty). Release gate:
  `cargo test --release --test shelem_bots_ac`.
- [ ] `pnpm tauri android build --debug --apk --target aarch64` compiles; the release
  `--apk --target aarch64` build is produced for the device pass, with the manifest still
  permission-free (AC-34 static half).
- [ ] Bundle audit: no dev bridge in `dist/`, no network/analytics/font CDN, tokens only (no hex
  literals in new components), no raster art.

Manual, user-owned (T14, not a developer task): the device checklist in `tasks.md`.

## 5. Gate-2 items needing explicit sign-off (interpretations, not scope changes)

1. **Widened `target`/`scores` to `u16`.** Forced by the 1200 target; Hokm's rule value and win
   condition are unchanged, and its suites change only where a `u8` literal meets the widened field.
2. **One view with `game` + optional sub-views** rather than a tagged union, so one board (AC-3),
   one command and one fixture remain. The common fields keep their names.
3. **`Phase` gains `auction`/`discard` for both games.** Hokm never emits them; a per-game phase
   enum would fork the TS mirror and every phase switch.
4. **The discard is folded into the ledger at confirm** (tricks + 1, card points + sum), not a
   synthetic trick: AC-17's board state and the final score cannot disagree, and no `last_trick`
   ever claims four unplayed cards. The discard's contents are dropped, never re-sent (AC-6).
5. **Made/failed wording (AC-25 vs §0.5 "for both teams").** The payload carries one `made` flag
   for the contract; the opponents' row always reports "scored what it made", which has no pass to
   fail. If the Gate-1 answer meant two flags, say so now — the summary line is the only surface.
6. **Both-over equal totals (AC-26).** "The higher total wins" leaves an exact tie undefined. A
   hand's two awards always differ (a made hand sums to 165, an odd split; a failed bid gives the
   declarer 0 and the opponents >0; a slam is 330–0), so the planned rule is: higher total wins;
   on an exact tie the final hand's higher award decides. Needs sign-off, and a unit test.
7. **The 16-card surface.** A single row cannot expose 16 cards at ≥24 px in 360 px
   (24 × 15 + 56 = 416 px), so the exchange is 2 rows × 8 fully-exposed cards (≈40 px step) — AC-7's
   floor met, the 44 px target bar waived only by the shipped measured hand-rail exception.
8. **The ladder is per hand, not per match.** §0.3 says "measured over whole matches"; AC-30 says
   per-hand team win rate and its Pass names the sim. The AC is what the sim can prove, so it wins:
   per-hand win rate with the declarer made-rate and mean bid. §0.3's "whole matches" is read as
   "bidding and play, not card play alone". A 1200-point match-level sim would be a second model
   (score accumulation + rematch), deliberately not built; the match-total path is covered by
   AC-26/27 tests.
9. **Help wording for the target.** AC-44 and the shipped text disagree ("configurable, commonly
   1200" vs one constant): the rewrite says 1200 is this app's target and there is no in-app
   setting, and drops the doubling sentence (or marks it as not played here).
10. **Automatic bot exchange (AC-19)** is the same `bot_turn` → UI `act` path at bot pacing, not an
    engine-side auto-action, so idempotency (`seq`), the sim and the hold behave as shipped.

## 6. What this plan deliberately does not do

No new dependency, no new crate, no new command, no state library, no animation library, no sound,
no stats, no mid-match save, no per-game settings, no target setting, no doubling, no variant modes,
no widow reveal, no change to Hokm's rules, scoring, rotation, bots or copy (AC-2 is the guard).
