# Bidel v0.2.0 — independent review

Scope: `git diff main...HEAD` on `feat/bidel` (reviewed at `839833e`); 57 files, ~20,484 insertions, 308 deletions, plus `specs/bidel/{spec,plan,help-copy}.md`. Re-reviewed fix commits `93b2380` + `3f914bf` only (`git diff 839833e..HEAD`, 18 files).
Rule of evidence: every finding has `file:line` and a reason. Style taste is not a finding.

GATE: PASS (blockers: 0, majors: 0)

The one major (F1) and both minors (F2, F3) are closed by `3f914bf`/`93b2380` and verified below. No ship-blocking correctness or security bug was found in the branch or in the fixes.

## Findings

| id | severity | file:line | what is wrong | why it matters | smallest fix |
|----|----------|-----------|----------------|----------------|--------------|
| F1 | major → **resolved** | `crates/hokm-engine/tests/bidel_bots_ac.rs:73-105`; `.github/workflows/release.yml:67-71` | The 1000-deal strength test is `#[cfg_attr(debug_assertions, ignore)]`, so a plain `cargo test` skips it. | AC-15's central claim was unproven on every default run. | **Fixed:** `verify` (Gates) job gained a step `cargo test --release --test bidel_bots_ac --test bots_ac --test shelem_bots_ac`. Verified: the step is in the job with no `if:`, no `continue-on-error`, no matrix, runs after `cargo test --workspace` (debug), and `--release` turns off `debug_assertions` so the `ignore` attribute does not apply — the test executes. `on.pull_request` triggers this job, so a flattened ladder blocks a merge. |
| F2 | minor → **resolved** | `src/components/PassingPanel.tsx:12`; `crates/hokm-engine/src/api.rs:138-147,193-196` | The pass cycle was duplicated on the UI side. | Two sources of truth for one rule; a drift would show the wrong direction. | **Fixed:** `MatchView.pass_direction: Option<PassDirection>` is filled from `bidel::passing::direction(self.hand_no)` (the engine's single cycle) in `bidel/view.rs`; Hokm/Shelem send `None`. The board renders `view.pass_direction` only under `phase === 'passing'`, so the value surviving into `playing`/`hand_complete` never paints a panel. No second table remains. TS mirror pins it in `types.ts`, `contract.test.ts` (domain + hand 1 right / hand 2 left / non-bidel null), and `wire.test.ts` (key set). |
| F3 | minor → **resolved** | `specs/bidel/spec.md:6` | Text miscounted its `[decision]` tags. | Misleads the next reader about which rules are discretionary. | **Fixed:** now "three places", and the third (variant exclusion, L35) is tagged; the three real decisions are 100-target, final-hand tie-break, and the exclusion. The count of four greps includes the meta-mention on L6 itself. |
| F4 | nit | `contract/fixture.json` (`+15,349` lines at review; +843 in the fix) | Large generated artifact. | Hard to review, but it is a generated gate, not hand-edited. | Keep it generated-only; note the size in PR checklists. |
| F5 | info (sound) | `src/screens/MatchEnd.tsx:52`, `src/components/HandSummaryPanel.tsx:29`, `src/game/announce.ts:23` | `?? 0` on `penalties[index]` is **required** by `noUncheckedIndexedAccess`. | Recorded so it is not "cleaned up" by a later reader. | No change — keep the `?? 0`. |

## Checked and found sound

- **Engine rules read in full**: `bidel/{play,passing,scoring,state,deal,view}.rs`. `play.rs` 2♣ forced lead, first-trick heart/Q♠ ban with the dead-hand escape, hearts-broken gating, follow-suit via `core::trick::legal_cards`; `passing.rs` right/left/across; `scoring.rs` 1/13/26 + moon + `match_winner` tie-break/draw; `state.rs` leader/rotate.
- **Q♠ first-trick escape is necessary, not a bug**: fires only when every held card is barred; shared path, covered by `ac7` + all-hearts test.
- **Hokm/Shelem regression is mechanical**: diffs add only `None` / `[0;4]` / `bidel: None` / `pass_direction: None` and new `WrongPhase` arms. No behaviour or copy change.
- **Wire contract safe by construction**: `Action::PassCards { cards: [Card; 3] }` makes 2-/4-card passes inexpressible; `pass_direction` is a closed enum (`right`/`left`/`across`) or `null`; TS mirror pins the shape and the fixture.
- **Gates green at review**: `cargo test -p hokm-engine`, `vitest` 88/88, `tsc --noEmit`, `npm run lint` (eslint + UI-purity + i18n).
- **Bot strength reproduced**: `sim --game bidel --deals 1000 --seed 42` → mean penalty easy 12.14 / normal 6.75 / hard 6.31; illegal 0; identical `deal_hash`.
- **a11y / i18n**: penalty header is a label; pass panel moves focus and uses one polite live region; draw path renders `matchend.drawn`; no colour literals outside `tokens.css`.

## Could not verify from the diff

- **Device behaviour**: real touch targets, 44 px hit areas, fan overlap on hardware.
- **Timing / feel**: bot delay and trick-hold pacing under real latency.
- **Native Persian reading**: RTL direction glyphs and sentence flow need a native reader.
- **Full browser e2e**: specs were read, not executed here.

## Re-review (fixes `93b2380` + `3f914bf`)

Inspected `git diff 839833e..HEAD` only (18 files):

- **F1** — `.github/workflows/release.yml:67-71`: the `cargo test --release --test bidel_bots_ac --test bots_ac --test shelem_bots_ac` step sits in the `verify` (Gates) job, which has no `if:` and runs on `pull_request`; the step has no `if:`, `continue-on-error`, or matrix; it follows `cargo test --workspace`; `--release` disables `debug_assertions`, so the `ignore` attribute is absent and the 1000-deal assertion runs. Confirmed against the maintainer's local report (`ok` under release, `ignored` under debug).
- **F2** — `api.rs` adds `PassDirection` and `MatchView.pass_direction`; `bidel/view.rs` fills it from `passing::direction(hand_no)` (one source); `hokm/view.rs` and `shelem/view.rs` send `None`. `PassingPanel` drops its `CYCLE` table and imports `PassDirection` from `ipc/types`. `Match.tsx:81` gates the panel on `phase === 'passing'`, so the field surviving into `playing`/`hand_complete` cannot show a stray panel; a `passing` view with a null direction would hide the panel, not misdirect it, and the engine only enters `passing` on hands 1–3 (direction always `Some`). `types.ts` adds the type + field; `contract.test.ts` validates the domain and asserts hand 1 `right` / hand 2 `left` / non-bidel `null`; `wire.test.ts` pins the key. Fixture regenerated and contains `right` (99), `left` (2), `null` (180).
- **F3** — `spec.md:6` now says "three places" and tags the exclusion on L35; the three real decision points are 100-target, final-hand tie-break, and the variant exclusion.
- **No new hole** in either diff: `across` is not represented in the fixture (only hands 1–2 pass there), so the wire gate asserts `{right, left}`; `across` is covered instead by the engine test `ac3_the_view_carries_the_hands_pass_direction` (hand 3) and the `bidelBoard` surface test. Acceptable coverage, noted rather than filed.
- **Not re-run here** (trusted from the maintainer's run): full `cargo test` (150), release ladders 3/9/4 with 0 ignored, fixture byte-identical twice, `vitest` 88, e2e 68. No command was spot-run because no claim looked unverifiable from the diff.

**Verdict:** the gate is now **PASS**. Neither fix makes anything worse.
