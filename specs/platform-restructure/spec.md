# Platform restructure — a card-game host, not a three-game app

Chogan's `NEW_GAME.md` (read 2026-12-15) is the model: a manifest and one folder per game over a core
owning only storage, i18n, sound and shared chrome — structure and idea borrowed, its implementation
not. Every rule value stays the engine's; this document states none.

## Goal

Varagh becomes a host for **any** card game. Hokm, Shelem and Bidel lose their union — one `MatchView`
of 26 mostly-`Option` fields (9 of them `Option`, measured at `88857b3`), one `Session` enum, one
449-line `Match.tsx` with five `game === '…'` branches — and each owns its rules, action and phase
types, player count, scoring, scoreboard shape,
board and copy, while a thin shell keeps card faces and back, table and seat chrome, tokens, i18n
plumbing, digit formatting, persistence and announcements. **"A game is a plugin" is observable:**
adding one touches that game's folder, one registry entry and nothing else; deleting one removes both,
and the rest still build, ship and play. Non-trick games must fit — no trick, no trump, draw and
discard piles, hidden hands, melds — so nothing shared may assume a trick, a trump, teams or four
seats.

## Roster (added 2026-12-15, user)

The target is every card game Chogan ships, not a hypothetical fourth one. Chogan's
`www/games.json` lists **17** games with `cat: "cards"`; this app already ships two of them (Hokm,
Shelem) plus Bidel, which Chogan does not have. The fifteen to come:

| # | id | game | seats | shape |
|---|---|---|---|---|
| 1 | `pasur` | Pasur | 2 | capture, no trick |
| 2 | `durak` | Durak | 2–4 | attack/defend, trump (`n >= 2 && n <= 4`) |
| 3 | `crazyeights` | Crazy Eights | 2–4 | shed, draw pile (`n >= 2 && n <= 4`) |
| 4 | `ginrummy` | Gin Rummy | 2 | meld, draw/discard (`hands: [[], []]`) |
| 5 | `blackjack` | Blackjack | 1–10 + dealer | hand totals, no trick (`n >= 1 && n <= HANDS`, `HANDS = 10`) |
| 6 | `speed` | Speed | 2 | real-time piles (`HAND 5, PILE 15, SIDE 5`) |
| 7 | `passit` | Pass It | 3–7 | pass-and-play (`MIN_BOTS 2, MAX_BOTS 6`) |
| 8 | `nainjaune` | Yellow Dwarf | 3–4 | payment board (`n === 3 \|\| n === 4`, five pots) |
| 9 | `koikoi` | Koi-Koi | 2 | hanafuda, meld (`hands: [d.slice(0, PER), d.slice(PER, 2 * PER)]`) |
| 10 | `hues` | Hues | 2+ | 108-card shedding, target 200 (`SIZE 108, PER 7, TARGET 200`, reverse is a skip at 2) |
| 11 | `peak` | Peak | 3–6 | climb/shed, six-card hands (`MIN 3, MAX 6, HAND 6`) |
| 12 | `klondike` | Klondike | 1 | solitaire |
| 13 | `spider` | Spider | 1 | solitaire |
| 14 | `freecell` | FreeCell | 1 | solitaire |
| 15 | `pyramid` | Pyramid | 1 | solitaire |

(Fifteen entry ids. **Every seat count above is read from Chogan's own engine**, 2026-12-15, after the
first draft guessed from names and got two wrong: `peak` is 3–6 seats with six-card hands (not a
solitaire) and `hues` is a 108-card shedding game to 200 (not a one-seat clue game). The remaining
counts were then verified the same way and the guesses replaced — `durak`/`crazyeights` cap at 4,
`passit` at 7, `nainjaune` is 3–4, `ginrummy`/`koikoi` are exactly 2, and Blackjack is not "one seat
plus a dealer" but up to ten hands against the dealer. The engine is the authority, not this table.)

**What that adds to the contract:** a game with **no opponent at all** (the four solitaires), a game
with **one seat and a dealer who is not a player** (Blackjack), a game with **a shared board rather
than a ring of seats** (Nainjaune's five pots, a solitaire's tableau), and a game where **a hand is
not dealt** (Speed's piles). The shell therefore cannot assume: an opponent, a seat ring, four seats,
a trick, a trump, a deal, or turn order.

## Acceptance criteria

1. **Per-game contract.** Each game's action type, phase type and board state live in its own module
   (`crates/hokm-engine/src/{hokm,shelem,bidel}/`) and its own frontend folder; the shared envelope
   carries that state in **exactly one** field, a union discriminated by registry id, and no other
   field is game-specific. **Pass:** game-named fields in `api.rs` + `src/ipc/types.ts` number 1.
2. **No rule in shared code.** A game's phases, legal moves, scoring, end condition, match target and
   hand size are code and constants in its own module. **Pass:** Hokm's 7, Shelem's 1200 and Bidel's
   100 sit in three module-local lines; the crate root re-exports none; `core/**` names no game.
3. **Deletable.** Deleting one game's Rust module, its frontend folder and its single registry entry
   leaves `cargo test --workspace`, `pnpm build` and the other two games' e2e suites green. **Pass:**
   throwaway branch, once per game; the diff is deletions plus one registry line.
4. **Addable.** The first new game — **Pasur**, 2 seats, capture, no trick, no trump, one per-seat
   pile count — is built on a branch touching no Hokm, Shelem, Bidel or shared component file, and
   **ships** (revised 2026-12-15: the user asked for Chogan's card games, so Pasur is the first
   release rather than a spike that is deleted). **Pass:** `git diff --name-only main` lists the
   new game's folders, its registry entry and only the seams Decisions #8 allows — no Hokm, Shelem,
   Bidel or shared component file; the three existing suites pass unchanged;
   Pasur plays a full match against a bot and its own axe/i18n/keyboard specs pass. The recipe is
   still written as a repo document a stranger can follow, because the next thirteen games follow it.
5. **Shared shell surface is closed.** The shared UI offers only card face and back, table and seat
   chrome, tokens, i18n plumbing, digit/score formatting, persistence, announcements. **Pass:**
   `grep -rniE "hokm|shelem|bidel|kot|hakem|penalt|hearts_broken|trump_call|auction|passing|discard"`
   over the shared UI directories hits nothing outside the registry file.
6. **No game branch, gate-enforced.** No `game === '…'` survives in a shared component or screen.
   **Pass:** that grep returns zero and `pnpm lint` fails if one reappears — a check added to
   `scripts/` beside `check-ui-purity.mjs`, which already ratchets the same way.
7. **Scoreboard shape is the game's.** Two team totals (Hokm, Shelem), four individual totals (Bidel),
   one pile count per seat (Pasur) — each summary component owns its shape. **Pass:** Bidel's summary
   and end screen show four per-seat totals and no team row; Hokm's the reverse; no shared file names a
   game; a fourth shape needs no edit to the other three.
8. **Player count is per game.** The seat count reaches the board as data; nothing shared is sized to
   four. **Pass:** `grep -nE "\[(u8|u16|u32); *[0-9]+\]" crates/hokm-engine/src/api.rs` finds no
   seat-indexed array; a 2-seat fixture renders two seats and a 4-seat fixture four, on one shell, with
   no layout break in either language.
9. **Hokm, Shelem and Bidel play exactly as today.** **Pass:** every increment leaves `pnpm lint`,
   `pnpm build`, `pnpm test` (88), `pnpm e2e` (68), `cargo test --workspace` (148), `cargo clippy
   --workspace --all-targets -D warnings`, `cargo fmt --all --check` and the release-only
   `cargo test --release --test bots_ac --test shelem_bots_ac --test bidel_bots_ac` green; no test is
   deleted, no count falls.
10. **Behaviour, not only tests, is preserved.** A seeded replay of one full match per game, recorded
    before any change, replays identically after every increment: deals, `legal` sets each turn, bot
    choices at each level, trick winners, per-hand and match scores, winner. **Pass:** replay diff
    empty; a fixture regenerated for the envelope differs only in field names and nesting, never in a
    card, a number or an outcome.
11. **One rule value is a per-game constant.** Changing Bidel's target or its per-hand values is a
    one-line edit inside `bidel/` that no other game and no shared file observes. **Pass:** change one
    on a throwaway branch; the other two suites show no diff and no failure. (Bidel's *correct* score
    is not decided here — out of scope.)
12. **Per-game accessibility and language hold.** Every game passes axe at zero WCAG 2.2 AA violations
    in en and fa, Persian digits in fa, Latin ranks in both, RTL intact, no colour literal outside
    `src/styles/tokens.css`, no emoji, non-card controls ≥ 44×44, and a keyboard-only path through a
    full match. **Pass:** the e2e a11y, i18n and keyboard specs run per game with no exception.
13. **Help, copy and menu come from the game and the registry.** Each game owns its Help sections,
    vocabulary and strings in its folder, both languages; menu, last-played memory and the playable
    roster derive from the registry list. **Pass:** dropping a registry entry drops that Help section
    and changes no other text; no orphan i18n key; `grep -rniE "hokm|shelem|bidel" src/screens/Menu.tsx`
    returns nothing; a registry entry alone makes a game appear, named, in the menu.
14. **Every increment ships.** After each one `main` is releasable: the signed arm64 APK builds and the
    app launches with all three games playable, none half-migrated. **Pass:** per-increment branch,
    pipeline green, one launch per game to its first hand.

## Out of scope

- Any game outside the fifteen-game roster; Pasur is in scope and ships (Decisions #6–#8).
- Changing Hokm, Shelem or Bidel rules, bots, or copy. Bidel's score correction is a separate small
  change; this spec only guarantees its value is a single per-game constant.
- Any server, online play, accounts or network; any new runtime dependency.
- New visual design, table art or motion: the extracted boards render today's look.
- The Android release mechanism (signing, publishing, versioning) beyond AC-14's "it still builds".
- The Bidel summary's exact numbers, the 5-player variants, and everything in `specs/bidel/spec.md`'s
  out-of-scope.

## Constraints

- Rust rules are already isolated in sibling modules over `core/`; **no rule is rewritten by this work**.
  The coupling to remove is the contract, the board and the scoreboard.
- Where the coupling must not reappear: no union type with per-game `Option` fields; no `game ===` in a
  shared component; no shared array sized to one game's seat count; no per-game constant in the crate
  root; no game name in the shared UI outside the registry.
- Tauri v2 + React + TypeScript + Rust, fully offline. en + fa with an in-game switch, Persian digits in
  fa, Latin card ranks, RTL-safe. No colour literal outside `src/styles/tokens.css`, no raster asset, no
  emoji, every control ≥ 44×44.
- Each increment is a shippable release; the previous game's path may stay beside the new one until the
  last game is extracted, and is deleted in the increment that finishes it.

## Risks & migration order

Incremental, one game per release, each step revertable by reverting one commit:

0. **Baselines, no code.** Seeded replays (AC-10), a11y and visual snapshots, gate counts. Adds files.
1. **Contract, alongside.** Modules gain their own action, phase and board-state types; the envelope
   gains its one discriminated field; old fields stay deprecated and unwritten, so the UI is untouched.
2. **Bidel first** — the outlier: four individual totals, the pass, no trump. The honest stress test of
   a contract that must also hold for a non-trick game; extracting it last would let the contract
   ossify around two trick games.
3. **Shelem** — auction and discard phases, two team totals plus a per-hand breakdown.
4. **Hokm** — by now the plainest; extracting it last proves the shell did not become Shelem-shaped.
5. **Delete the union**, the dead fields and every `game ===` branch; add the grep gates to `pnpm lint`
   so it cannot return; regenerate the fixture; confirm AC-10.
6. **Pasur spike**, review, delete; write the recipe (AC-4).

The one risk that makes this a big-bang rewrite anyway: **if a game's board cannot run beside the legacy
board behind the same route** — if `Match.tsx`'s state hook, pause sheet, keep-awake and announcement
effects are tangled with the ten branches and cannot be lifted into the shell once, before step 2. Then
steps 2–4 collapse into one commit and "every increment ships" is met only at the end. Step 1 finds that
out cheaply.

## Open questions

1. **Does the first game's engine live in Rust or TypeScript?** Trick games with bots are Rust today;
   five solitaires and a real-time game may not need the Rust engine, and a second engine language is
   a real cost. The architect must present both with a recommendation, not decide silently.
2. **Must a non-trick game reuse the felt and the seat ring**, or may it lay out differently (two rows,
   draw and discard piles) sharing only cards, tokens and controls? The roster above implies the latter
   is necessary; confirm before the shell is frozen around the felt.
3. **Which of the fifteen ships first after Pasur**, and does the order favour Persian games (Pasur,
   Durak, Hokm-family) over the solitaires? A default order is proposed in the plan; the user may
   reorder without changing the platform work.

## Decisions (answered by the user, 2026-12-15)

1. Scope: per-game contract + board, **incremental**, one game extracted per release; each step
   revertable on its own.
2. Shipped tests may be edited for the envelope's shape — imports, moved fields, nesting — **as long as
   no assertion weakens and no count falls**.
3. The union is **deleted with the last extraction**; no compatibility shim release.
4. **Bidel's score correction lands before the restructure**, so the replay baseline in AC-10 is
   captured from correct behaviour. The correction: the score is **negative from 0 and a player loses
   at −100**, not an ascending penalty total.
5. Any card game, including **non-trick** and **solitaire**, is in scope. Chogan's 17 card games are the
   roster (see Roster); Pasur is the first real one and is no longer a deleted spike.
6. A reviewed Pasur **ships** rather than being deleted, so AC-4 was revised accordingly.
7. **T8 Pasur match shape (2026-12-22): first to 62.** Deal scores accumulate (clubs majority 7, 10♦
   3, 2♣ 2, each ace 1, each jack 1, each sur 5); after a deal, if either seat has 62 or more the
   match ends and the higher total wins; level totals play another deal. The first player alternates
   each deal; the local human starts deal 1. Chogan's engine is a single deal and is the rules
   reference for the deal itself, not for the match end.
8. **AC-4's "registry entry and manifest" seam (T8 evidence, 2026-12-22).** A new game necessarily
   touches the wiring every registry entry relies on, and those edits are allowed: the Rust dispatch
   and contract harness (`games.rs`, `lib.rs`, `api.rs` derive if the new action is not `Copy`,
   `sim.rs`, `replays.rs`, `contract_fixture.rs`, `contract/fixture.json`,
   `contract/replays/pasur.json`), the frontend registry and its merged dictionary entry
   (`registry.ts`, `dict.ts`), a hold guard in `useMatch.ts` when the game has no trick, per-game
   e2e/a11y/i18n/help specs, the dev/e2e port configs, the purity gate's game-name lists, and the
   i18n gate's CSS scan covering every stylesheet under `src` (so a game's own CSS stays gated). Not
   allowed: editing any Hokm, Shelem or Bidel file or any shared component under `src/components/**`;
   a game's own CSS lives in its own folder. Pass = the diff contains no existing game folder or
   shared component edit, and every shared line is one of these seams.

Decision log: 2026-12-22 — Pasur match ends at 62 (higher total wins; tie plays another deal), local
human leads deal 1 and first alternates each deal.

