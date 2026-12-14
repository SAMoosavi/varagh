GATE: PASS (blockers: 0, majors: 1 — pre-existing, not caused by this diff)

Scope: uncommitted working tree, frozen to `src/components/LanguageControl.tsx` (new),
`src/components/PauseSheet.tsx`, `src/screens/Menu.tsx`, `src/i18n/index.ts`,
`src/styles/components.css`, `e2e/match.spec.ts`. `docs/release.md` and `specs/varagh/spec.md`
excluded as instructed. AC-50 read from spec §3.

Mechanical gates run here, all green: `pnpm lint` (eslint + `check-ui-purity.mjs` +
`check-i18n.mjs`), `pnpm exec tsc --noEmit`, `pnpm test` (10 files, 61 tests). Playwright was not
run (needs the cargo devbridge + dev server), so every e2e statement below is read from the code,
not observed.

The change does what AC-50 asks: one `LanguageControl` shared by menu and sheet, same endonyms,
`aria-pressed` marking the active one, `lang` on each button, `dir`/`lang` still written only by
`applyDocument()` in `i18n/index.ts`, the match untouched because the locale lives outside
`useMatch`. Rules honoured: no new runtime dep, no colour literal (the new CSS rule is layout only),
no emoji, no game logic touched, tap height still `--tap-min`, dictionary key set unchanged (AC-10
lint green), and card faces are untouched so AC-8 cannot regress. `boardPrint` is a genuinely
strong guard: a re-deal would break rank+suit, score, active seat and `data-seq`, so "Resume is not
a new deal" is really asserted rather than assumed.

## Findings

- **[major] `src/components/PauseSheet.tsx:22-23` + `src/screens/Match.tsx:203-209` — the sheet
  claims to be a modal but never behaves as one.** `role="dialog" aria-modal="true"` with no focus
  move on open, no focus trap, no `inert`/`aria-hidden` on the board, and no Escape handler
  (`grep -rn "inert|autoFocus|\.focus()|keydown" src` → nothing). Keyboard: pressing Pause leaves
  focus on the (now scrim-covered) `pause` button, and Tab walks the 13 hand cards and the empty
  seat labels before it reaches Resume/Help/Menu/the new language row; screen readers are told the
  rest of the page is inert while it is fully navigable. Why it matters: AC-50 puts a new control on
  this surface and the whole a11y block (AC-45–AC-49) targets exactly this kind of failure; a
  four-button modal that a keyboard user has to tab 13 cards into is not operable in practice.
  → On open, `ref.current?.focus()` the resume button, put `inert` on the Table wrapper while
  `paused`, and close on Escape (`onResume`). Not introduced by this diff (T10 shipped it), which is
  why the gate is not held — but it is the one place I would not leave to T15.

- **[minor] `e2e/match.spec.ts:704-715` — the assertion is blind to the one thing AC-50 is about:
  the board's text.** Everything `boardPrint` reads is locale-invariant by construction (Latin card
  ranks, Persian digits folded back to Latin, a test id, an engine counter), and the only board
  string checked (`table-header` → `دور`) is read *after* Resume, where `setPaused(false)` forces a
  re-render anyway. So a board that ignored the locale while the sheet is open — visible through the
  78 % scrim — would still pass. → Add one line before line 708:
  `await expect(page.getByTestId('pause')).toHaveText('مکث')` (or a seat name). That proves the
  board behind the sheet re-rendered, which is the assertion the AC actually needs.

- **[minor] `e2e/match.spec.ts:681-698` — the 360×640 fit and 44 px tap-target checks run in `en`
  only.** AC-7/AC-45 apply to both locales and the fa labels are different strings (`ادامه`,
  `راهنما`, `منو`), so the "still fits without a scroll" guarantee is unproven in the locale the AC
  is demonstrated in. The `fit` evaluate is inline, so re-running it after the switch is ~6 lines
  (or hoist it to a local helper and call it twice).

- **[minor] `src/screens/Match.tsx:203` / `src/App.tsx:88` — the pause sheet does not stop the bots,
  so AC-50's "identical to the pre-pause board" only holds on your own turn.** `useMatch` is gated on
  `route === 'match'`; `paused` never reaches it, so a pause taken while a bot is thinking lets the
  bots finish the trick behind the scrim and Resume shows a moved board (`useMatch.ts:151`). The new
  test deliberately pauses only when it is the human's turn (comment at `:651-655`) — the single
  state in which nothing can change — so it cannot see this. Pre-existing T10 behaviour, not caused
  by the diff. → Either pass `!paused` down (`useMatch(route === 'match' && !paused)`), or reword
  AC-50's Pass to "same hand and scores" if the live-hand-under-the-sheet is intended.

- **[minor] `e2e/match.spec.ts:647` — the spec never pins the browser locale while selecting buttons
  by English name.** Playwright's context locale defaults to the system locale; `i18n.spec.ts:4`
  pins `locale: 'en-US'` "so the suite means the same thing on a fa-locale machine", but
  `match.spec.ts` does not, and this test adds `'Play'`, `'Language'` and `'English'` to that
  dependence. On a fa-OS dev machine it fails at line 649. → One line at the top of the file:
  `test.use({ locale: 'en-US' })`. Pre-existing pattern, but the new test inherits it.

- **[nit] `src/components/LanguageControl.tsx:12` — `t('menu.language')` labels a control that is no
  longer menu-only.** The group is announced as "Language" in the pause sheet while the key says
  `menu.*`; the next person wanting a pause-specific label has to fork it. → Rename to
  `language.label` in both dictionaries (key parity preserved), 3 lines.

- **[nit] `e2e/match.spec.ts:699,709` — screenshot names break the repo convention.** Every other
  artefact is `*-360x640.png` (`menu-360x640.png`); these are `pause-language-en.png` /
  `pause-language-fa.png` in a gitignored dir. Cosmetic, but the pair is what the AC's "screenshot in
  both languages" deliverable points at.

- **[nit] `e2e/match.spec.ts:661-667` — the hand-rolled deadline loop is weaker than the file's own
  helpers.** It cannot step past a `hand-summary` or `match-complete` board (it would spin the full
  60 s of 15 ms round trips and then fail on the second `expect`), where `playUntil`/`expect.poll`
  already exist 400 lines up. Same behaviour in 5 fewer lines, and it fails in seconds.

## Checked and fine

- **Menu still re-renders on locale change, no stale closure.** Two independent subscriptions
  (`App.tsx:67`, `Menu.tsx:29`), so the bare `useLocale()` in Menu is redundant rather than load-
  bearing — its comment slightly overstates necessity, but the behaviour is right. `LanguageControl`
  reads `locale` fresh every render and `setLocale` is module-level, so the `onClick` closure cannot
  go stale. `Match` subscribes at `:44`, so the board behind the sheet does repaint on a switch (the
  code is correct; only the test cannot prove it — see the first minor).
- **The sheet still fits 360×640 without scrolling.** Rows: padding 48 + title ≈25 + 3 × 44 +
  lang 44 + 4 × 12 gaps ≈ 297 px against a 640 px overlay with `place-items: center` — 343 px of
  scrim spare, no overflow rule anywhere, and the new e2e assertion (en) confirms it at runtime.
- **RTL.** The only style change is `justify-content: center` on `.pause-sheet .lang` — layout, no
  physical property (the `check-i18n` logical-property gate passes), and the row itself flips with
  the page. Card faces untouched.
- **Files moved cleanly.** `LANGUAGES` now lives in `i18n/index.ts` where both screens can see it;
  the menu's DOM is byte-identical to before (same `.menu__settings > .lang` position), so
  `menu-360x640.png` and `shell.spec.ts:190-215` are unaffected.

## Not checked / follow-ups

- **Playwright not run** (`pnpm e2e` needs `cargo build --bin devbridge` and the dev server). All
  e2e findings above are static reads. Nothing here looks flaky on paper: the test pauses in the one
  state where no engine answer is in flight, and every `expect` after the switch is either retrying
  or locale-invariant.
- **No device run** — safe-area insets change the overlay's padding on Android; the 297 px figure
  assumes a browser viewport.
- **Contrast measured by hand, not by tool:** `--text-muted` (#b9cbbf) on `--surface-felt-edge`
  (#082a20) ≈ 9.1:1 and `--text-on-felt` higher, so the row inherits compliant ink in the sheet; the
  a11y spec's axe pass over the pause sheet (`a11y.spec.ts:238-241`) will confirm.
- **`e2e/__screenshots__` pair not reviewed visually** — the two new PNGs are not generated here.
- If you read "[major] must fix before merge" literally, this gate is FAIL; I did not, because the
  diff neither causes nor worsens that defect — it inherits it unchanged and the fix is orthogonal
  to AC-50.
