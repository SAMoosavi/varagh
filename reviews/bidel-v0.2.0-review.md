# Bidel v0.2.0 — independent review

Scope: `git diff main...HEAD` on `feat/bidel` (HEAD `839833e`); 57 files, ~20,484 insertions, 308 deletions, plus `specs/bidel/{spec,plan,help-copy}.md`.
Rule of evidence: every finding has `file:line` and a reason. Style taste is not a finding.

GATE: FAIL (blockers: 0, majors: 1)

One major keeps the gate red: the only 1000-deal strength assertion AC-15 names is skipped by a normal `cargo test` (`debug_assertions`). Everything else passes; no ship-blocking correctness or security bug was found.

## Findings

| id | severity | file:line | what is wrong | why it matters | smallest fix |
|----|----------|-----------|----------------|----------------|--------------|
| F1 | major | `crates/hokm-engine/tests/bidel_bots_ac.rs:73-105` | `ac15_the_levels_differ_over_a_thousand_deals` carries `#[cfg_attr(debug_assertions, ignore = "the 1000-deal table is a release gate")]`. A plain `cargo test` compiles in debug and therefore **skips** the only assertion that hard < normal < easy over 1000 deals. | AC-15's central claim ("the levels differ measurably") is unproven on every default test run; a bot regression that flattens the ladder passes CI silently. A skipped test that *states* the AC is the failure mode the spec forbids. | Either run the suite once with `--release` in CI and document that command, or give the gate a debug-cheap subset (e.g. 100 deals) that runs by default and keep the 1000-deal table as the release pass. |
| F2 | minor | `src/components/PassingPanel.tsx:12` | The pass cycle is re-derived on the UI side as `CYCLE = [null,'right','left','across']` from `hand_no % 4`, duplicating the engine's `passing.rs` ordering. `MatchView` exposes no `pass_direction` field. | Two sources of truth for one rule. If the engine's cycle order changes, the panel still renders the old direction — the player is shown passing the wrong way while the engine moves cards the new way. No test ties the two tables. | Add `pass_direction: Option<PassDirection>` to `MatchView` (filled from the engine's own cycle) and render that; or add a contract test asserting the two tables agree for `hand_no` 1..8. |
| F3 | minor | `specs/bidel/spec.md:6` | The text says there are four places marked `[decision]`, but only two tags exist (target 100; final-hand tie-break). | A spec that miscounts its own decisions misleads the next reader about which rules are settled vs. discretionary. | Correct the count to two, or tag the other two decision points the sentence intends. |
| F4 | nit | `contract/fixture.json` (`+15,349` lines, now 39,598) | The AC-20 fixture pinned every Hokm/Shelem/Bidel exchange and grew by ~15.5k lines in one commit. | Large generated artifacts are hard to review; a bad regeneration can hide a wire change inside 15k lines of churn. This file is a gate, not a hand-edited source, so noise is bounded — noted, not blocking. | Keep it generated-only; if human review of wire changes matters, add a `git diff --stat contract/fixture.json` line to the PR checklist rather than shrinking it. |
| F5 | info (sound) | `src/screens/MatchEnd.tsx:52`, `src/components/HandSummaryPanel.tsx:29`, `src/game/announce.ts:23` | `?? 0` on `penalties[index]` / `bidel.penalty[index]` is **required** by `tsconfig.json`'s `noUncheckedIndexedAccess`, not dead defensive code. | Recorded so it is not "cleaned up" by a later reader: removing it fails `tsc`. | No change — keep the `?? 0`. |

## Checked and found sound

- **Engine rules read in full**: `bidel/{play,passing,scoring,state,deal,view}.rs`.
  - `play.rs` 2♣-forced first lead (L26-33), first-trick heart/Q♠ ban with the "barred cards still get a card" escape (L34-47), hearts-broken gating on led-suit ≠ hearts (L52-63), follow-suit delegated to `core::trick::legal_cards`.
  - `passing.rs` right=`next()`, left=3×`next()`, across=`partner()`; matches `CYCLE` indexing and AC-3.
  - `scoring.rs` 1/heart, 13/Q♠, moon = shooter 0 / others 26 / total 78; `match_winner` = lowest total, tie-break by final-hand points, else `None` (draw).
  - `state.rs` `leader()` = 2♣ holder, `rotate()` sets `current`, hand-4 opens directly in `Playing`.
- **Q♠ first-trick escape is necessary, not a bug**: it fires only when every card a seat holds is barred, because the alternative is a dead hand; `ac7` and the all-hearts test cover the path, and the code path is shared.
- **Hokm/Shelem regression is mechanical**: diffs add only `None` / `[0;4]` / `bidel: None` and new `WrongPhase` arms for `PassCards`/`Passing`. No behaviour or user-facing copy changed.
- **Wire contract safe by construction**: `Action::PassCards { cards: [Card; 3] }` makes 2- or 4-card passes inexpressible; `penalties: [u16;4]`, `bidel_winner: Option<Seat>`, `hearts_broken`, `first_trick` are unambiguous; Hokm/Shelem fill zeros/`None`/false. TS mirror in `src/ipc/types.ts` pins the same shape and `contract.test.ts` gates it.
- **Gates executed and green**: `cargo test -p hokm-engine` (lib + tests, incl. `contract_fixture`), `vitest run` 88/88, `tsc --noEmit` clean, `npm run lint` (eslint + `check-ui-purity` + `check-i18n`) clean.
- **Bot strength reproduced, not just asserted**: `sim --game bidel --deals 1000 --seed 42` → mean penalty easy 12.14 / normal 6.75 / hard 6.31; illegal 0; identical `deal_hash` at all three levels.
- **a11y / i18n**: penalty header is a label not a control; `PassingPanel` moves focus to the section and uses one polite live region; draw (`bidel_winner === null`) renders `matchend.drawn`; announce path reads `bidel_winner` correctly; no colour literals outside `tokens.css`.

## Could not verify from the diff

- **Device behaviour**: real touch targets, 44 px hit areas, fan overlap on physical hardware.
- **Timing / feel**: the `?think=0` bot delay and trick-hold pacing under real latency.
- **Native Persian reading**: RTL direction glyphs and sentence flow need a native reader.
- **Full browser e2e**: `e2e/bidel.spec.ts` and the a11y/help specs were read, not executed; only unit/vitest/lint/tsc/sim were run here.
