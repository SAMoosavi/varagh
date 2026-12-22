# Platform restructure — architecture, contracts, build order

Binding input: `specs/platform-restructure/spec.md` (AC-1…AC-14, Constraints, order, decisions 1–6).
No AC changes here; interpretations are marked **D-note** and belong in the plan sign-off. No rule
value is restated.

Roster read from Chogan's engines, not inherited: pasur 2 (`hands: [[],[]]`), blackjack 1 + dealer
(`HANDS = 10`), speed 2 (`for p < 2`), pyramid 1 (`ROWS 7, N 28`), passit 3–7 (`MIN_BOTS 2, MAX_BOTS
6`), **peak 3–6** (`MIN 3, MAX 6`, six-card hands — the table's "1, solitaire" is wrong), **hues 1→n**
(*also wrong*: seven cards, `TARGET 200`). Open decision 1.

## Invariants

1. **I1** No game name in a shared file. Only `crates/hokm-engine/src/games.rs`, `src/games/registry.ts`
   and the game's own folder may name a game.
2. **I2** The envelope grows a field only when *every* game uses it; anything else — including every
   optional thing, so the envelope holds no `Option` — goes in the payload.
3. **I3** `core/**` names no game. `core::Seat` is the **four-seat ring geometry of the trick games**,
   not the app's player-count model.
4. **I4** The shell is frozen at what Hokm + Shelem + Bidel need; a new game adds no shared component
   (AC-4) and repeats small layout in its folder until a second game justifies promotion.
5. **I5** Every board is reachable behind the same route and the same `Match` shell.
6. **I6** A rule value is one module-local constant; none at the crate root (AC-2).
7. **I7** Every rule piece is `cargo test`-able and replayable from a seed (AC-10).

## D1 — Envelope: one field, internally tagged by registry id

Options: (a) flat `MatchView` with `serde_json::Value` payloads — loses typed wire and the fixture
pin; (b) one envelope + per-game payload as an internally tagged union; (c) enum with a shared
`phase`/`current`/`hand_counts` — solitaire and Speed cannot fill them.

**Pick (b).**

```rust
// api.rs — no game name, no seat, no array
pub struct View { pub seq: u32, pub turn: Turn, pub difficulty: Difficulty, pub state: AnyState }
pub struct Response { pub view: View, pub bot: Option<BotTurn> }
pub struct BotTurn { pub action: AnyAction, pub think_ms: u16, pub level: Difficulty }
pub enum Turn { Human, Bot, Idle }   // who owes a decision; the bot loop reads only this

// games.rs — the registry, the one shared file naming games
#[serde(tag = "game", rename_all = "lowercase")]
pub enum AnyState { Hokm(hokm::View), Shelem(shelem::View), Bidel(bidel::View) }
#[serde(tag = "game", content = "action", rename_all = "lowercase")]
pub enum AnyAction { Hokm(hokm::Action), Shelem(shelem::Action), Bidel(bidel::Action) }
```

Wire: `{"seq":3,"turn":"bot","difficulty":"normal","state":{"game":"hokm","phase":"playing",…}}` —
`state` flattened by internal tagging (newtype variant over a struct: serde's supported case; if
rejected, `content = "state"` and only the fixture changes). `action` is adjacent-tagged because each
game's `Action` already carries `tag = "type"`, so the fixture still pins
`{"game":"hokm","action":{"type":"call_trump","suit":"hearts"}}`.

TS mirror: `View`, `Request { start_match | act | bot_turn | view }`, `Response` in `src/ipc/types.ts`
(no game name), with `AnyState`/`AnyAction`/`GameId` from `src/games/registry.ts`, narrowed on
`view.state.game`. Dies: `MatchView`, `Game`, `Phase`, every `*Hand`/`*View`, `Kot`, `PassDirection`,
`BotTurn.seat`, `you`, `current`, `hand_counts`, `SEATS`; `Turn` replaces `current === you` in
`useMatch` and deletes `isTurnPhase`.

**Fixed arrays:** `Discard { cards: [Card; 4] }` and `PassCards { [Card; 3] }` move into the game
that owns them, so the guarantee becomes *per game* and is enforced at the smallest possible scope: a
neighbour cannot widen it, and a game that discards an arbitrary number says `Vec<Card>` plus the
`legal` set it reports. The envelope holds no array, so AC-8's grep over `api.rs` returns empty.

**D-note 1:** AC-1's "game-named fields in `api.rs` + `types.ts` number 1" is the field `state`; the
unions live in the two registry files, which exist to name games (I1).

## D2 — Rust: typed enum in a registry file, not a trait object

Options: (a) `dyn Game` trait — serde needs one concrete union, `view` returns a per-game payload,
`Observation` is per game, and dispatch would need downcasting; (b) enum with typed payloads in
`games.rs`; (c) today's enum in `api.rs` — what AC-1 forbids.

**Pick (b)**: exhaustive, so a forgotten game is a compile error in one file, not a silent default.

```rust
impl AnyGame {
    pub fn act(&mut self, seq: u32, action: AnyAction) -> Result<(), EngineError> {
        match (self, action) {
            (Self::Hokm(s), AnyAction::Hokm(a)) => s.act(seq, a),
            (Self::Shelem(s), AnyAction::Shelem(a)) => s.act(seq, a),
            (Self::Bidel(s), AnyAction::Bidel(a)) => s.act(seq, a),
            _ => Err(EngineError::WrongPhase), // another game's action is not legal in this phase
        }
    }
    pub fn state(&self) -> AnyState; pub fn turn(&self) -> Turn;  // per game
    pub fn bot_turn(&self, level: Difficulty) -> Option<BotTurn>;
}
```

`act` validates without knowing the game because each game's `act` already owns `seq`, phase,
legality and scoring; the registry only proves the action belongs to the live game. `Engine::handle`
keeps `asked = matches!(…, BotTurn)`, so polling stays pure and idempotent.

**Bots.** `bot/` splits by owner: `hokm/{easy,normal,hard,search,strength,bid}.rs` + `hokm/bot.rs`
(`Observation`, `for_level`), `shelem/bot/`, `bidel/bot/`; each game exposes
`fn bot_turn(&self, level) -> Option<BotTurn>` and returns its own `think_ms`. No trait, so a game
with no bots is `Self::Klondike(_) => None` with no unused method, and Speed's `think_ms` is its own
low value rather than the shipped 350–1500 band.

**D-note 2:** a mismatched `AnyAction` tag returns `WrongPhase`; a `WrongGame` variant would add an
error code and two dictionary strings for a state no user can reach.

## D3 — Frontend: shell, kit, board

**`Match.tsx` becomes the router plus the shell effects — and its effects do lift once, before the
first extraction.** Ledger: (1) unmount → `setPaused(false)` — shell; (2) focus back to pause — shell;
(3) the null / `starting` / `match_complete` early returns — shell; (4) `useAnnouncement` — per game
(`announce(prev, next, locale)`); (5) the exchange `choice` reducer — per game (Shelem discard, Bidel
pass); (6) discard→hand focus — per game (the panel owns it). Only 1–3 are shared, and 4–6 depend on
nothing but `Card`. **T2 makes the router render one `LegacyBoard` for all three ids; if T2 ships, the
spec's steps 2–4 cannot collapse.**

| survives shared | becomes per game |
|---|---|
| `src/cards/**` (face, back, button, glyph, court, `cardKey`, `sortHand`) | `AuctionPanel`, `DiscardPanel` → `shelem/` |
| `components/Frame.tsx` (header, pause, status region, inert, `seq`/`phase` hooks) | `PassingPanel` → `bidel/` |
| `components/Seats.tsx` — `SeatView[]`, 0–6 seats by `side` | `HandSummaryPanel`, `MatchEnd` verdict/score block |
| `components/Seat.tsx` (de-gamed: `hakem` → `mark`), `Hand.tsx`, `PlayedArea.tsx` | board layout, copy, Help, i18n keys |
| `Header`, `LanguageControl`, `PauseSheet`, `Scoreboard` (two numbers), `ipc/client.ts`, `game/*`, `i18n/**`, `styles/**` | everything else |

`Table.tsx` splits into `Frame` + `Seats`; `Seats` is what proves **AC-8** (2-seat and 4-seat fixture
on one shell, no layout break) and is a refactor of shipped files. `game/seats.ts` (`TEAM_OF`,
`NAME_OF`, `ofTeam`) moves to `src/game/ring.ts`, the four-seat kit no shell file imports (I3). A board
is typed by its payload (`{ view, match }: { view: View & { state: BidelState }; match: Match }`);
`hasLiveHand` becomes `entry.isLive(view.state)`, so no game name reaches `src/game/`.
**D-note 3:** Open question 2 — non-trick games do **not** reuse the felt or the ring; Pasur lays out
two rows and its own piles inside `src/games/pasur/`, sharing cards, tokens and controls only (I4).

## D4 — Seats: keep `Seat`, take seats out of the envelope

Options: (a) `SeatIndex(u8)` everywhere — rewrites Hokm's `partner()`/`team()`/scoring and ~148 tests
for no rule change (AC-9: no count may fall); (b) one enum with `None`/2-seat variants — every 1–2
seat game ignores four dead variants; (c) keep `Seat` as the trick ring's helper and put no seat in
the envelope.

**Pick (c).** Each payload names its own seats — `hokm::View.current: Seat`, `pasur::View.current: u8`,
`klondike` none — and the human is the game's `LOCAL` constant, not `Seat::South` in `api.rs`. The
shell needs nothing: `Turn` says who owes a decision, and the game's board renders `SeatView[]`.
`core::{Seat, Team, SEATS, partner, next}` stay untouched, documented as the four-seat geometry (I3).
`Seat`/`SEATS` leave `src/ipc/types.ts`; a 4-seat game's `view.ts` declares its own union and tuple;
Pasur never imports them.

**D-note 4:** AC-8's two-seat fixture is proven by `Seats` in T2, two releases before Pasur ships.

## D5 — Bots: per-game capability, not a global ladder

`Difficulty` (three shared values, persisted by the menu) stays; capability becomes per game. Each
registry entry declares `levels: 'three' | 'none'` so the menu hides the picker for solitaire (AC-13),
and each game maps a level to its own policy and `think_ms` (0 is legal: Speed). No shared
`BotPolicy`: Hokm's lives in `hokm/bot.rs`, Bidel's in `bidel/bot/`, and a game with none has no bot
module. `bin/sim.rs` + `bot/strength.rs` move to `hokm/` and gain `--game` so any bot-bearing game can
be simulated — that is what keeps strength evidence possible for new games.

## D6 — Registry, manifest, gates

```rust
// lib.rs: one line per game
pub mod hokm; pub mod shelem; pub mod bidel;
// games.rs: one arm per game
pub enum AnyGame { Hokm(hokm::GameState), Shelem(shelem::GameState), Bidel(bidel::GameState) }
```
```ts
// src/games/registry.ts: one line per game
export const REGISTRY = { hokm, shelem, bidel }
```

Entry: `{ id, nameKey, seats: number[] | null, levels, Board, announce, isLive, help, i18n }`; an id
the Rust registry does not know starts nothing and returns `EngineError::UnknownGame` (one variant,
two dictionary entries). **No separate JSON manifest**: Chogan's `games.json` exists because its games
are separate HTML pages; here the registry module *is* the manifest, and a JSON twin would drift. Game
strings live in `src/games/<id>/i18n.ts` (`{ en, fa }` partials); `i18n` merges `REGISTRY[*].i18n` into
`DICTS` and derives `Key` from the merged object — no circular import, and a missing `fa` key still
fails the build.

Gates in `pnpm lint` (extend `scripts/check-ui-purity.mjs`, alive from T2 with a shrinking allowlist):
- game-name regex over `src/components|screens|game|ipc/**` and Rust outside `src/<id>/**` + `games.rs`
  → zero (AC-5); `game === '…'` / `.state.game ===` outside `src/games/**` → zero (AC-6);
- `\[(u8|u16|u32); *[0-9]+\]` in `api.rs` → zero (AC-8);
- `check-i18n.mjs` also scans `src/games/*/i18n.ts`: no empty value, no orphan key, en/fa parity.

**D-note 5:** AC-3's "one registry line" — Rust also needs `pub mod <id>;` in `lib.rs` (the `#[path]`
alternative moves the declaration into `games.rs` but breaks every `hokm_engine::hokm::…` import). The
plan reads "entry" as enum arm + module line, and counts both as the game's deletions.

## D7 — All game rules in Rust

Options: (a) one Rust engine, one wire; (b) solitaires/Speed in TS, trick games in Rust; (c) all TS.

**Pick (a).** (b) creates a second rule home: the purity gate exists to forbid rules in the UI, the
fixture pin covers only Rust, and AC-10's replay plus the strength harness are Rust — a TS game needs
its own RNG, its own replay fixture and its own test gate. (c) discards 148 tests and the bot tuning.
Solitaire's real worry is drag latency, not language: one local `invoke` per move, no per-frame
traffic, and four of the five solitaires need no search — the easiest modules in the crate. A shared
`src/solitaire/` (pile helpers, no game name) arrives with the first solitaire, not with Pasur.

## T1…T12 — one session each, `main` releasable after each

| # | task | may touch | acceptance | proves `main` ships |
|---|---|---|---|---|
| T0 | Baselines, no product code: seeded full-match replay per game (`sim --record --game`), `contract/replays/<game>.json`, a replay test, gate counts, e2e screenshots, and a **semantic** fixture differ (cards/numbers/outcomes, not bytes) | `bin/sim.rs`, `tests/replays.rs`, `contract/replays/`, `scripts/` | AC-10 harness exists before any change | added files only |
| T1 | Rust registry beside the wire: `games.rs` `AnyGame` over the three states; `Engine.session: Option<AnyGame>`; old `Session` deleted | `games.rs`, `lib.rs`, `api.rs`, `*/mod.rs` | fixture byte-identical | 148 + clippy + fmt; APK |
| T2 | Lift the shell once: `Match` = router + effects 1–3; `Table` → `Frame` + `Seats`; panels/`seatsOf`/pills/`choice` → `src/games/legacy/`; 2- and 4-seat fixtures | `screens/Match.tsx`, `components/**`, `src/games/**`, `App.tsx` | AC-5, AC-6, AC-8, AC-9, AC-14 | lint/build/test 88, e2e 68, one launch per game. **Go/no-go** |
| T3 | Envelope alongside: `View`/`Turn`/`AnyState`/`AnyAction`, per-game payloads, flat `MatchView` still written by each game's temporary `legacy_view()`; fixture and replay regenerated | `api.rs`, `games.rs`, `<id>/view.rs`, `ipc/types.ts`, `games/registry.ts`, `contract/**` | AC-1 (`state`), AC-10 (semantic diff empty) | UI untouched; every gate; APK |
| T4a | Bidel payload: `bidel::View`/`Action`/`PassDirection`, `100` module-local, emitted as `AnyState::Bidel` | `bidel/**`, `api.rs`, fixture | AC-3, AC-11 | replay identical |
| T4b | Bidel board, summary (four totals, no team row), end, announce, help, i18n | `src/games/bidel/**`, `registry.ts`, `Seat.tsx` | AC-3, AC-7, AC-12, AC-13 | Bidel e2e + axe + keyboard; all suites |
| T5a | Shelem payload: auction/discard types, `1200`, `ShelemHand` local | `shelem/**`, `api.rs`, fixture | AC-2, AC-11 | replay identical |
| T5b | Shelem board + `AuctionPanel`/`DiscardPanel` + summary + help | `src/games/shelem/**`, `registry.ts` | AC-3, AC-7, AC-12, AC-13 | Shelem e2e unchanged |
| T6a | Hokm payload: `View`/`Action`/`Kot`, `7`, `Observation` → `hokm/bot.rs`, sim → `hokm/` | `hokm/**`, `bot/**` split, `api.rs` | AC-1 (1 field in api.rs), AC-2 | replay identical, sim numbers unchanged |
| T6b | Hokm board + summary + end + help | `src/games/hokm/**`, `registry.ts` | AC-3, AC-7, AC-12 | Hokm e2e unchanged |
| T7 | Delete the union: flat `MatchView`/`Action`/`HandSummary`/…, `legacy_view()`, `lib.rs` constants; add the four greps + i18n gate; regenerate fixture and replay | `api.rs`, `games.rs`, `lib.rs`, `<id>/**`, `scripts/*.mjs`, `package.json` | AC-1, AC-2, AC-5, AC-6, AC-8, AC-10, AC-11 | greps zero; 148/88/68; APK; three launches |
| T8 | Pasur ships: engine, bot, board with its own piles, help, i18n, axe/keyboard | `crates/…/pasur/**`, `games.rs`, `lib.rs`, `src/games/pasur/**`, `registry.ts` | AC-4, AC-7 (new shape), AC-12, AC-13, AC-14 | `git diff --name-only main` = game folder + registry lines; old suites unchanged |
| T9 | Recipe + deletability proof: `docs/adding-a-game.md`; one throwaway branch per shipped game deleting it, green run recorded | `docs/` | AC-3, AC-4 | recorded green run; no product change |

Order: T0 → T1 → T2 → T3 → T4a → T4b → T5a → T5b → T6a → T6b → T7 → T8 → T9. Every task but T2
reverts as one commit; T2 is the only one whose failure re-plans the series.

## Risk register

1. **Forces big-bang:** the shell effects cannot be lifted (T2). Pause/focus/announce/exchange/hold
   are entangled with those five branches; if 1–3 cannot leave `Match.tsx` without behaviour change, steps
   2–4 merge into one commit. **T2 ships or the series stops** — that is the cheap test the spec asks
   for, and T2's diff is deletions plus one router.
2. **Fixture/replay divergence (T3):** the fixture is byte-compared and AC-10 permits only
   names/nesting to differ. T0's semantic differ is the gate; both files regenerate in T3's commit.
3. **Seat-count ripple (T2):** `seatsOf`, `announce`, `TEAM_OF` and the seat ring assume four and are
   shared. `SeatView[]` + `ring.ts` land in T2 with the two-seat fixture, before any extraction.
4. **i18n key merge (T2–T3):** `Key` is `keyof typeof en`; merging game dicts can widen `t()` or slip
   past the `fa` parity check. The gate learns `src/games/*/i18n.ts` in the same commit; `Key` derives
   from the merged object.
5. **An `Option` returns** (I2): a board needing a new field tempts `View` to grow one — greps plus
   review rule.
6. **Speed's real-time model** fights `seq` and the one-bot-at-a-time loop. Last in the order; if
   simultaneous play cannot be expressed it ships as paced turns or waits — a game-side call.

## Open decisions for the user

1. **Correct the spec roster.** Peak is 3–6 seats (climb/shed, not solitaire) and Hues is n-seat
   (108-card shedding, not a one-seat clue game). **Recommend:** a two-line amendment to the Roster
   table, no AC change; this plan schedules their real counts and does not inherit the table.
2. **Engine language.** The spec asks for a recommendation rather than a silent decision.
   **Recommend:** all rules in Rust (D7) — the replay, strength and rule-test gates already are Rust,
   and a TS game is a second rule home the purity gate exists to prevent.
3. **Ship order after Pasur.** **Recommend:** Pasur → Durak → Hues → Crazy Eights → Pass It → Peak →
   Nainjaune → Gin Rummy → Koikoi → Blackjack → the five solitaires → Speed last: Persian and
   variable-seat games first (they stress the envelope), the real-time one last.
