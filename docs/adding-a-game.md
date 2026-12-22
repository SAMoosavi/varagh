# Adding a game

Varagh is a host for card games. A game is a plugin: its rules, state machine, bots, board, end
screen, announcements, Help and both languages live in its own folders, and the two registry files
are the manifest. There is no separate `games.json` — the Rust enum and `src/games/registry.ts` are
the registry, and the compiler names every arm a new game has to add.

This is the recipe for the next game, worked through with **Pasur** (T8, the first game added after
the restructure). It ends with the T9 proof that a shipped game can be removed again. Read
`specs/platform-restructure/spec.md` (AC-1…AC-14, Decision #8) and
`specs/platform-restructure/plan.md` (D1–D7) alongside it: this document is the file list and the
commands those decisions turn into.

## What a game owns

| Part | Path |
|---|---|
| Rust module | `crates/hokm-engine/src/<id>/` — `mod.rs`, `state.rs`, `view.rs`, `rules.rs` / `deal.rs` / `scoring.rs`, `bot/` when it has bots |
| Rust tests | `crates/hokm-engine/tests/<id>_ac.rs`, `crates/hokm-engine/tests/<id>_bots_ac.rs` (release ladder included) |
| Replay | `contract/replays/<id>.json`, recorded by `bin/sim.rs --record` and replayed by `tests/replays.rs` |
| Contract fixture | one scripted session added to `tests/contract_fixture.rs`; the generated `contract/fixture.json` is committed |
| Frontend folder | `src/games/<id>/` — `Board.tsx`, `End.tsx`, optional `Summary.tsx` and panels, `announce.ts`, `help.ts`, `i18n.ts`, its own `.css` |
| Frontend test | `src/test/<id>.test.ts` |
| E2E | `e2e/<id>.spec.ts` |
| Registry entries | one arm in `crates/hokm-engine/src/games.rs` (plus `pub mod <id>;` in `lib.rs`) and one block in `src/games/registry.ts` |

The shell owns everything else and a game must not edit it:

- `src/components/**` (Frame, Header, Seats, Seat, HandRail, TrickArea, Scoreboard, PauseSheet,
  LanguageControl) and `src/cards/**` (card faces and buttons render; no rules).
- `src/game/**`, `src/screens/**`, `src/App.tsx`, `src/ipc/**`, `src/i18n/{en,fa,format,index,useLocale}.ts`.
- `src/styles/**` — a game's CSS lives in its own folder, uses tokens from `styles/tokens.css` and
  logical properties only.
- `crates/hokm-engine/src/core/**`, `bot/**`, `rng.rs`, and `api.rs` (the envelope never changes;
  the allowed edits are dropping `Copy` from a derive when the new action is not `Copy` and the
  unit tests below the envelope).
- Another game's folder or files: `crates/hokm-engine/src/<other>/**`,
  `src/games/<other>/**`, `src/test/<other>.test.ts`, `e2e/<other>.spec.ts`.

Keep a game small: a shared component or helper is not added for one game (I4) — repeat small
layout in the game's folder until a second game needs it. Never put a rule in shared code: no
`isLegal`, no `rankValue`, no `game === '…'` branch outside `src/games/**`; the purity gate fails
on all of them.

## Seams a new game may touch (Decision #8)

Decision #8 allows the wiring every registry entry relies on. Everything in this table is allowed;
nothing else is.

| Seam | Files | What changes |
|---|---|---|
| Rust module manifest | `crates/hokm-engine/src/lib.rs` | `pub mod <id>;` and the doc comment |
| Rust dispatch | `crates/hokm-engine/src/games.rs` | `Game`, `AnyGame`, `AnyState`, `AnyAction` variants and every match arm (`new`, `game`, `seq`, `difficulty`, `state`, `turn`, `act`, `bot_turn`), plus the games list in its test |
| Wire derives | `crates/hokm-engine/src/api.rs` | only when `Action` is not `Copy` (Pasur carries `Vec<Card>`): drop `Copy` from `AnyAction`/`BotTurn`, add the new action to the serialisation test. The envelope `View` stays `seq`, `turn`, `difficulty`, `state`. |
| Simulation | `crates/hokm-engine/src/bin/sim.rs` | `Sim` variant, name/parse, strength table and record branch; the default game stays `hokm` |
| Replay harness | `crates/hokm-engine/tests/replays.rs` | `Any` variant and its arms (`start`, `state`, `seq`, `difficulty`, `turn`, replay branch) |
| Fixture harness | `crates/hokm-engine/tests/contract_fixture.rs`, `contract/fixture.json` | one scripted session for the game; regenerate the fixture (below) |
| Replay file | `contract/replays/<id>.json` | new file, recorded once (below) |
| Frontend registry | `src/games/registry.ts` | phase/action/state/union types, `GAME_IDS` (append), `PHASES`/`ACTIONS` (and a domain list if the wire gains one), `AnyState`/`AnyAction` arms, `REGISTRY` entry |
| Frontend dictionary | `src/i18n/dict.ts` | import the game's `en`/`fa` partials and spread them into both locales |
| Hold guard | `src/game/useMatch.ts` | only when the view has no `trick`/`last_trick` field: the `'trick' in next.state` guard (as Pasur needed) |
| Contract test | `src/test/contract.test.ts` | the game's state key list, hand summary/row shapes, action shapes, the phase list, the typed action union |
| Purity gate | `scripts/check-ui-purity.mjs` | add the id (and any game-specific term) to `gameName`; add `<id>/` to the Rust game-folder list |
| i18n gate | `scripts/check-i18n.mjs` | none after T8: it discovers `src/games/<id>/i18n.ts` and scans every `src/**/*.css`. T8 widened the CSS scan from `src/styles` to all of `src` (Decision #8). |
| E2E config | `playwright.config.ts`, `vite.config.ts` | project + `app.testIgnore` + `a11y` dependency; next free `/__engineN` bridge and comment |
| Shared E2E | `e2e/a11y.spec.ts`, `e2e/help.spec.ts`, `e2e/i18n.spec.ts` | the game's phase sweep, Help assertions/terms, fa sweep |
| CI ladder | `.github/workflows/release.yml` | add `--test <id>_bots_ac` to the release-only bot step when the game has one |

Forbidden: editing any other game's Rust or frontend file, any shared component under
`src/components/**`, any shared stylesheet, the envelope's fields, or another game's test file.
Also forbidden: putting a game's vocabulary or constants in shared code, and adding a game name to
shared UI or shared Rust outside the dispatch seams above and the game's own folders.

## Step by step

### 1. Write the candidate contract first

Decide the shape before writing code:

- **Seats.** `core::Seat` is the four-seat trick ring, not the app's seat model (D4). A game with
  any other count uses local indices (Pasur uses `u8` 0 and 1) and its own `LOCAL`, `SEATS`.
- **Phases, actions, view.** The envelope has only `seq`, `turn`, `difficulty`, `state` (I2). All
  game state goes in `<id>::View`; no `Seat`, no `Option`, no fixed array in `api.rs::View`
  (the gate checks this). `Turn` is `Human | Bot | Idle`; the board never decides who acts.
- **Constants.** Match target, hand size, penalties and the like are module-local constants in
  `<id>/mod.rs` (AC-2, I6); none at the crate root, none in shared code.
- **Engine surface.** `mod.rs` re-exports `Action`, `Phase`, `GameState`, `View` and the local
  constants; `GameState` provides `new_match(seed: Option<u64>, difficulty: Difficulty) -> Self`,
  `seq()`, `difficulty()`, `act(seq, action)`, `view(local_seat)`, `turn()`, `bot_turn(level)`.
  A test helper like `with_target` is fine when it is module-local and only reached by tests.
- **Bots.** Three levels if the game has them; the `Difficulty` enum is shared and persisted, the
  policies are the game's own. A game with no bots returns `None` from `bot_turn`.
- **Information boundary.** The view is one seat's payload and what is public — never the
  opponent's hand. The bot's `Observation` likewise carries only what its seat may see.

Write the acceptance checks with the contract: the game must be reachable through the same
`Match` route, `Turn` must drive the bot loop, and every refusal must leave the state untouched.

### 2. Build the Rust module

`crates/hokm-engine/src/<id>/`:

- `state.rs` — the state machine. Check everything before mutating: `Err` (stale `seq`, wrong
  phase, illegal card, wrong game's action) leaves the state byte-for-byte unchanged, and `seq`
  advances only on success. Seed every random decision from the match seed — the deal from
  `Rng::new(seed)`, each bot decision from `Rng::derive(seed, seq, seat)` — never from a clock or a
  shared advancing generator, so recording and replay are deterministic (AC-10, AC-28); a
  `seed: None` start is the only clock read.
- `rules.rs` / `deal.rs` / `scoring.rs` — pure rule functions, no I/O, no shared game names.
  Trick games may use `core::{deck, trick, seat}` and `bot::*`; a non-trick game can skip them.
- `view.rs` — the serde view: `view(&self, seat) -> View` and `turn(&self) -> Turn`. The outer
  `AnyState` tags it with `game`; the view itself carries no `game` field. Every field is either
  public information or this seat's own.
- `bot/` — `bot/{mod,easy,normal,hard}.rs` per game: a `Difficulty` picks a zero-sized policy; the
  policy sees an `Observation` with only its own hand and public state; `bot_turn` returns a
  `BotTurn` with `AnyAction::<Id>(…)`, `think_ms` (shared `bot::think_ms` or the game's own) and
  `level`. Polling twice returns the same move.
- `mod.rs` — module docs, `pub mod`s, re-exports, `LOCAL`, `SEATS`, `MATCH_TARGET`.

Wire it in, letting the compiler list the arms: `lib.rs` (`pub mod <id>;`), `games.rs` (all
enums and matches), `api.rs` only if the action needs the derive change, `bin/sim.rs`, and
`tests/replays.rs`. `cargo check --workspace` finds every exhaustive match.

### 3. Replay, fixture and Rust tests

- **Sim and replay.** Add the game to `bin/sim.rs`: `Sim` variant, name, parse, strength table and
  record path. Record the committed replay:

  ```bash
  cargo run --release --bin sim -- --game <id> --deals 1 --seed 42 --record contract/replays/<id>.json
  ```

  `tests/replays.rs` must fail if a rule, a legal set, a bot move, a trick winner, a summary or the
  final view moves. Add the game's row to `contract/replays/README.md`.
- **Contract fixture.** Add a scripted session to `tests/contract_fixture.rs` that reaches every
  phase and every action the game owns (and both bot and human steps). Regenerate and commit:

  ```bash
  UPDATE_FIXTURE=1 cargo test --test contract_fixture
  cargo test --test contract_fixture
  ```

  The plain run compares bytes and fails on any difference, so the committed fixture is always
  what the current binary emits.
- **`tests/<id>_ac.rs`.** Gap coverage through the public engine API: a full match, the
  turn/legal contract, alternation/rotation where the game has it, and typed `StaleSeq`,
  `WrongPhase`, illegal-move and wrong-game refusals that leave the state untouched.
- **`tests/<id>_bots_ac.rs`.** Levels play legal full matches with no refusals; `bot_turn` is
  deterministic; the sim is byte-identical; the 1000-deal strength ladder is
  `#[cfg_attr(debug_assertions, ignore = "the 1000-deal table is a release gate")]`. Run it in
  release locally and add its target to the release ladder in `.github/workflows/release.yml`
  (below).

### 4. Build the frontend folder

`src/games/<id>/`:

- `Board.tsx` — receives `{ match, view, pauseRef }` (`BoardProps`), narrows
  `view.state.game === '<id>'`, and forwards actions with `match.act({ game: '<id>', action })`.
  It imports its own CSS. It must expose the hooks the shared specs use: `data-testid="table"`,
  `data-seq={view.seq}`, `data-phase={state.phase}`, `data-game="<id>"`, `data-testid="table-header"`,
  a pause button `data-testid="pause"` with `pauseRef` calling `match.setPaused(true)`, and
  `inert={match.paused}` on the table. Playable cards use `CardButton` in a
  `data-testid="hand-rail"` container; the legal set comes from the engine only.
  A trick game can render inside the shared `Frame` (header, scoreboard, pause, test hooks), as
  Hokm and Bidel do; a non-trick game lays out its own `<main>` with the same hooks, as Pasur does
  (D-note 3).
- `End.tsx` — `{ view, announcement, onReplay, onMenu }` (`GameEndProps`) for `match_complete`:
  `data-testid="match-end"`, a `data-testid="play-again"` button, the winner and final scores, and
  a Menu button. The shell renders it when `view.state.phase === 'match_complete'`.
- `Summary.tsx` (optional) — the game's own hand or deal breakdown, rendered in the board's
  summary phase and on the end screen when useful.
- `announce.ts` — `announcementOf(previous: View, next: View, locale: Locale): string | null`.
  One sentence for each meaningful transition (turn, trick, score, match end), built from
  dictionary templates with `cardName`/`formatNumber`; never colour alone; return `null` when
  nothing happened.
- `help.ts` — `GameHelp`: `id: 'help-<id>'`, a title key, prose sections whose ids anchor
  `help.spec.ts` (`help-<id>-<section>`), and vocabulary rows (`{ fa, latin, suit?, sense }`).
  All prose lives in the game's dictionary. The Help page groups games in `GAME_IDS` order and
  displays one shared vocabulary table; the first game's prose opens the page and the last
  game's scoring closes it.
- `i18n.ts` — `{ en: { … }, fa: { … } }` partial with the `<id>.` key prefix. Both languages must
  have the same keys, no empty string, no key that shadows the shared dictionary or another game,
  and every key must be used by a `t('…')` or a template prefix (the i18n gate checks all of
  this). `fa` is typed against `en`, so a missing key fails `pnpm build`.
- `<id>.css` — colours from tokens only (no literal anywhere under `src/games/**`), logical
  properties only (`margin-inline-start`, never `margin-left`), numbers formatted with
  `formatNumber`, and negative/score numbers wrapped in `dir="ltr"` as LTR islands. The board
  must fit 360×640 with no sideways scroll and every control at least 44×44 px.
- Register: in `src/games/registry.ts` add the types, append the id to `GAME_IDS`, add the
  `AnyState`/`AnyAction` arms and the `REGISTRY` entry
  (`{ id, nameKey, Board, MatchEnd, announce, isLive, help, i18n }`), and add the phase/action
  names to `PHASES`/`ACTIONS` (plus a new domain list if the wire gains one). In
  `src/i18n/dict.ts` add the imports and the two spreads. In `src/game/useMatch.ts` add the hold
  guard only if the game's view has no `trick` field.
- Add `src/test/<id>.test.ts` for the game's helpers and every announcement branch in both
  locales (vitest; see `src/test/pasur.test.ts`).

### 5. E2E

- `playwright.config.ts`: add `{ name: '<id>', testMatch: '**/<id>.spec.ts', dependencies: ['app'] }`,
  add `'**/<id>.spec.ts'` to the `app` project's `testIgnore`, and add `'<id>'` to the `a11y`
  project's `dependencies`.
- `vite.config.ts`: add the next free dev bridge. Today: `/__engine` (match spec), `/__engine2`
  (wake), `/__engine3` (Shelem), `/__engine4` (Bidel), `/__engine5` (Pasur); a new game gets
  `/__engine6`. Update the comments in both config files.
- `e2e/<id>.spec.ts`: route `**/__engine` to the game's bridge in `beforeEach` and seed
  `start_match` so the match is deterministic; cover a whole match by mouse, a whole match by
  keyboard alone (AC-40), and `fa` digits/ranks/LTR islands/no sideways scroll. As Bidel's spec
  does, add greyscale cues where colour carries meaning with screenshots into
  `e2e/__screenshots__/` (ignored by git).
- Shared specs:
  - `e2e/a11y.spec.ts`: add the game's phase sweep in `en` and `fa` — axe WCAG 2.2 AA zero
    violations, 44 px targets, and a card-like exemption only if a drawing cannot satisfy
    `label-content-name-mismatch` (Pasur's capture options are `.pasur__option`).
  - `e2e/help.spec.ts`: add the game's Help assertions, vocabulary terms, and move the
    last-section anchor (`#help-<last>-score`) and the vocabulary row count to the new last game.
  - `e2e/i18n.spec.ts`: add the game's `fa` sweep.
- `match.spec.ts` is Hokm's serial spec on `/__engine`; do not reset its match from another spec.
  Run a targeted project while iterating:

  ```bash
  pnpm exec playwright test --project <id>
  ```

  `pnpm e2e` uses the dev server on port 1421 (`strictPort`); free 1421 first.

### 6. Gates

Add the game's name to `scripts/check-ui-purity.mjs` (`gameName` regex and the Rust game-folder
list). Then run the same gate as a release (see `docs/release.md`):

```bash
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo test --release --test <id>_bots_ac   # when the game has a release-only ladder
pnpm lint                                   # eslint + check-ui-purity + check-i18n
pnpm build                                  # tsc --noEmit && vite build
pnpm test                                   # vitest
pnpm e2e                                    # local only, not in CI
```

If the game has a release-only bot ladder, add its test target to the
`Bot ladders (release-only)` step in `.github/workflows/release.yml`:

```yaml
- name: Bot ladders (release-only)
  run: cargo test --release --test bidel_bots_ac --test bots_ac --test shelem_bots_ac --test pasur_bots_ac --test <id>_bots_ac
```

(That step is edited explicitly per game; T8 missed `pasur_bots_ac` — see the T9 findings below.)

### 7. Release

Merge the branch through a pull request: every push to `main` runs the gates, builds and signs the
Android APK and publishes it (see `docs/release.md`). The version bump is its own commit, as
`da4050d` did for Pasur: bump the version in `package.json`, `src-tauri/tauri.conf.json`,
`crates/hokm-engine/Cargo.toml`, `src-tauri/Cargo.toml`, `plugins/keep-awake/Cargo.toml` and
`Cargo.lock`, with a `chore(release): 0.x.0 — <Game> ships` message.

## Worked example: Pasur (T8)

Pasur shipped in the commit range `396e629..ea2d65b` (the game in `6b6a762`, its tests and two spec
seams, then two review rounds; merged as PR #10, `79cd1f9`; released as 0.4.0 at `da4050d`): 41
files, +19,894 / −71.

**New files (22):**

- `crates/hokm-engine/src/pasur/{mod,state,view,deal,rules,scoring}.rs` and
  `bot/{mod,easy,normal,hard}.rs` — two-seat capture, first to 62 (spec Decision #7), module-local
  `LOCAL = 0`, `SEATS = 2`, `MATCH_TARGET = 62`; local `u8` seats instead of `Seat`; no trick.
- `crates/hokm-engine/tests/{pasur_ac,pasur_bots_ac}.rs`.
- `contract/replays/pasur.json` (recorded with `sim --game pasur --deals 1 --seed 42 --record`).
- `src/games/pasur/{Board,End,Summary}.tsx`, `{announce,help,i18n}.ts`, `pasur.css` — its own
  two-row table, capture picker (`.pasur__option`), deal summary, Help sections and four
  vocabulary rows.
- `src/test/pasur.test.ts`, `e2e/pasur.spec.ts`.

**Modified seams (19):** `lib.rs`, `games.rs`, `api.rs` (dropped `Copy` from `AnyAction`/`BotTurn`
because `Action::PlayCard { card, take: Vec<Card> }` is not `Copy`; the envelope did not change),
`bin/sim.rs`, `tests/replays.rs`, `tests/contract_fixture.rs`, `contract/fixture.json`,
`src/games/registry.ts`, `src/i18n/dict.ts`, `src/game/useMatch.ts` (hold guard for a state with no
`trick`), `src/test/contract.test.ts`, `e2e/{a11y,help,i18n}.spec.ts`, `playwright.config.ts`,
`vite.config.ts`, `scripts/check-ui-purity.mjs`, `scripts/check-i18n.mjs` (CSS scan widened to all
of `src`), and `specs/platform-restructure/spec.md` (the T8 decision/AC-4 revision, not a game
file).

**Commands that proved it:**

```bash
cargo test --workspace
cargo test --release --test pasur_bots_ac
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --all --check
pnpm lint
pnpm build
pnpm test
pnpm e2e
```

The resulting tree at 0.4.0 (`0d514f0`) is the baseline of the removal proof below: `cargo test
--workspace` 202 passed / 0 failed / 5 ignored, vitest 15 files / 103 tests, `pnpm lint` and
`pnpm build` exit 0, `pnpm e2e` 77 passed (6.5 min).

## The "addable" check (AC-4)

On the game branch, run `git diff --name-only main` and check every line:

- [ ] Only the new game's folders and files (`crates/hokm-engine/src/<id>/**`,
  `crates/hokm-engine/tests/<id>_*.rs`, `contract/replays/<id>.json`, `src/games/<id>/**`,
  `src/test/<id>.test.ts`, `e2e/<id>.spec.ts`), the Decision #8 seams above, and nothing from
  another game, `src/components/**`, or `src/styles/**`.
- [ ] `src/ipc/types.ts` unchanged; the envelope is still `seq`, `turn`, `difficulty`, `state`.
- [ ] `api.rs::View` unchanged — no game field, no `Option`/`Seat`/fixed array; the new game's
  types live in its own module.
- [ ] No shared component was added; new layout and CSS live in `src/games/<id>/`.
- [ ] No game name, game branch, card rule or rule constant appears in shared code (the purity and
  i18n gates are green).
- [ ] Every string exists in both `en` and `fa`; every CSS file is token-only and logical-only.
- [ ] A full match against a bot works; its axe, i18n and keyboard-only specs pass; the game
  appears in the menu picker and Help.
- [ ] Existing suites pass unchanged (no assertion weakened, no test count lower).
- [ ] `cargo test --workspace`, clippy, fmt, `pnpm lint`, `pnpm build`, `pnpm test`, `pnpm e2e`
  all green; release ladder updated if the game has one.
- [ ] `release.yml`'s release-only bot step names the new game's ladder target.
- [ ] Version bump and release notes are a separate commit (`docs/release.md`).

## Proof that a game can be removed (T9)

Each shipped game was deleted on a throwaway branch off `origin/main` at `0d514f0`: the game's
Rust module and tests, frontend folder and unit test, replay, e2e spec, registry/dispatch arms,
its rows in the shared contract/e2e tests, its e2e project/bridge, its gate list entries and its
release ladder target were removed, `contract/fixture.json` was regenerated, and all gates were
run. The branch was then deleted; the proof commits below are unreferenced locally and were not
pushed. No product change was made on `main`.

| Game removed | Proof commit | Diff | `cargo test --workspace` | `pnpm test` | `pnpm lint` / `pnpm build` | `pnpm e2e` |
|---|---|---|---|---|---|---|
| Pasur | `fcf2322` | 37 files, +33 / −19,815 | 157 passed, 0 failed, 4 ignored | 14 files, 95 passed | both exit 0 | 69 passed (7.1 min) |
| Bidel | `f35bb80` | 43 files, +33 / −37,659 | 158 passed, 0 failed, 4 ignored | 14 files, 81 passed | both exit 0 | 68 passed (7.4 min) |
| Shelem | `da40ea4` | 46 files, +45 / −44,852 | 165 passed, 0 failed, 4 ignored | 14 files, 97 passed | both exit 0 | 50 passed (5.6 min) |
| Hokm | `7360fb1` | 54 files, +348 / −30,840 | 173 passed, 0 failed, 3 ignored | 14 files, 99 passed | both exit 0 | 64 passed (2.8 min) |

All four trees build and run with the deleted game gone. What the diff had to touch besides
deletions:

- **Pasur:** 15 modified files — its rows removed from `contract.test.ts`, `e2e/a11y`
  (including the `.pasur__option` exemption), `e2e/help` (terms and the last-section anchor moved
  to Bidel), `e2e/i18n`, `sim.rs`, `replays.rs`, `contract_fixture.rs`, `games.rs`, `lib.rs`,
  `registry.ts`, `dict.ts`, the purity lists, `playwright.config.ts` and `vite.config.ts` (dropped
  `/__engine5`), plus the regenerated `contract/fixture.json`. (`api.rs` has no Pasur tests, so it
  was not touched.)
- **Bidel:** 19 modified — also removed `--test bidel_bots_ac` from `release.yml`, shifted
  `e2e/pasur.spec.ts`'s picker index (4 → 3), and removed Bidel assertions from
  `src/test/announce.test.ts`.
- **Shelem:** 22 modified — also removed `--test shelem_bots_ac`, shifted the picker indices in
  `e2e/bidel.spec.ts` and `e2e/pasur.spec.ts`, removed Shelem fixtures/assertions from
  `src/test/{announce,bidelBoard}.test.ts`, retargeted the merged-dictionary check in
  `src/test/i18n.test.ts` to Bidel, and removed the Shelem `a11y` phase sweep.
- **Hokm:** 33 modified; see finding 3 — the Hokm removal needed edits outside the Decision #8
  seams and lost shell e2e coverage with `e2e/match.spec.ts`.

### Findings for AC-3 and AC-4

1. **AC-3's "deletions plus one registry line" is not literal.** Every removal needed removal
   edits beyond deletions: the deleted game's own assertions in shared tests (`contract.test.ts`,
   `api.rs` tests, `e2e/{a11y,help,i18n}.spec.ts`), its project/bridge in the two configs, its
   name in the purity lists, its target in `release.yml`, and a regenerated `contract/fixture.json`.
   Even a game's own test names its siblings: `tests/pasur_ac.rs` lists one action from every other
   game to prove the wrong-game refusal, so deleting Bidel, Shelem or Hokm edits Pasur's test too.
   Nothing weakened another game's assertions, but the diff is deletions plus removal edits, not a
   single registry line. Either AC-3 is read that way (the spec should say so), or the shared
   expectations need to become derived rather than hard-coded (see 2).
2. **Shared tests hard-code the roster.** The menu picker indices (`button:nth-child(N)` in
   `e2e/bidel.spec.ts` and `e2e/pasur.spec.ts`), the default game, the Help page's last-section
   anchor, and the Help vocabulary counts (26 rows / 4 suit glyphs before Hokm's removal, 14 / 0
   after) are asserted literally in shared tests. Removing a game necessarily moves them; a
   spec decision is needed on whether that stays an accepted proof edit or those assertions should
   derive from `GAME_IDS`/`REGISTRY`.
3. **Hokm, the original default game, does not fit AC-4's seams.** Its removal required:
   - `crates/hokm-engine/src/shelem/state.rs`'s unit test imported `crate::hokm::MATCH_TARGET` — a
     cross-game reference in another game's file that was already in `main`;
   - `src/test/bidelBoard.test.ts` imported Hokm's `Board`, `MatchEnd`, and `HokmState` as shared
     test fixtures; `src/test/announce.test.ts`, `src/test/wire.test.ts`,
     `src/test/keepAwake.test.ts` and the shared `src/test/sample.ts` used Hokm as the sample
     game; `src/test/i18n.test.ts` expected Hokm's vocabulary. All were retargeted to
     Shelem/Bidel;
   - `crates/hokm-engine/src/bot/{normal,hard}.rs` kept a `call_trump` helper only Hokm used; it
     was deleted to keep clippy `-D warnings` clean;
   - Hokm's state-machine tests lived in the shared `crates/hokm-engine/tests/rules_ac.rs` (718
     of its 967 lines; the rest tests the shared trick core) rather than a Hokm-only test file;
     they were removed from it;
   - `DEFAULT_GAME` changed to `shelem` (Hokm was the fresh-profile default);
   - `e2e/match.spec.ts` was Hokm's e2e spec but also held shared shell checks (trick hold,
     reduced motion, pause modal, think time, live region, mid-match language switch). Removing
     Hokm removed those checks; moving them to a game-neutral spec is a follow-up. `e2e/wake.spec.ts`
     and the a11y keyboard test were retargeted to the new default (Shelem).
4. **Leftovers that are not coupling.** After the Hokm removal, the tree still carries Hokm's
   words in shared places: `contract/replays/README.md` (also missing Pasur), the `table.title` /
   `seat.hakem` keys in `src/i18n/{en,fa}.ts` and `App.tsx`'s sample seats, `.trump-choose*` in
   `src/styles/components.css`, "Hokm rules above" in `src/games/shelem/i18n.ts`, "بی‌حکم"/"حکم"
   in `src/games/bidel/i18n.ts`, `hakem|trump_call` and the `crates/hokm-engine` path in
   `scripts/check-ui-purity.mjs`, `hâkem|hakem` in `e2e/help.spec.ts`, and
   `not.toHaveProperty('next_hakem')` in `src/test/contract.test.ts`. The tree builds and all
   gates pass with them; they are recorded here rather than folded into the proof.
5. **Help vocabulary belongs to games.** Hokm's Help carried the four suit glyphs and the Hokm
   terms; deleting Hokm took them out of the one shared vocabulary table (26 → 14 rows, 4 → 0
   glyphs), and `e2e/help.spec.ts` was edited to match. If the suit glyphs should outlive any one
   game, they belong to shared Help, not a game — a product decision.
6. **Release ladder gap from T8.** `.github/workflows/release.yml` names
   `bidel_bots_ac`, `bots_ac` and `shelem_bots_ac` in the release-only bot step; `pasur_bots_ac`
   was not added, so Pasur's 1000-deal strength test is ignored in debug and skipped in the
   release gate. Recipe step 6 adds it for the next game; adding the missing
   `--test pasur_bots_ac` is a one-line CI fix outside T9's docs-only scope.
