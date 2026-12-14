GATE: PASS (blockers: 0, majors: 0)

Scope: `git diff main..HEAD` on `feat/shelem` (14 commits, 56 files, +21 251 / −191), working tree
clean. Read end to end: the Shelem rules and state machine (`shelem/{state,scoring,deal,view}.rs`),
the wire (`api.rs`, `ipc/types.ts`, `contract/fixture.json`), all bot levels (`bot/*.rs`), the
`hokm` widening, `bin/sim.rs`, the rule/bot/fixture tests, and every touched frontend file plus the
new e2e specs. No blocker and no major was found: the rules the ACs name are implemented as stated.

Executed (read-only): `cargo test --workspace` (all green), `cargo test --release --test
shelem_bots_ac` (4/4, incl. the 1000-deal AC-30 table and the byte-identical AC-33 run), `pnpm test`
(67/67), `pnpm exec tsc --noEmit`, `pnpm lint` (eslint + ui-purity + i18n). `sim --game shelem
--deals 200 --seed 42` printed a stable table with `illegal 0`, `no_decl 0`, `no_out 0`.

## Findings

- [minor] crates/hokm-engine/src/api.rs:259-261 — the `Session::bot_turn` doc says "its bidding is
  T10's, so an auction turn still offers nothing", but `shelem::GameState::bot_turn`
  (shelem/state.rs:454-461) answers `Phase::Auction` with a bid or a pass, and the shipped UI relies
  on that to run the auction. A comment that contradicts the code at the single dispatch point is a
  trap for the next reader (it is what a "the auction is bot-dead" bug report would cite) → rewrite
  it to "Shelem answers bid/pass, discard and card decisions from its own state".

- [minor] crates/hokm-engine/src/shelem/state.rs:481-489 — `discard_choice` sorts by
  `(card_points, rank)` and drops the four lowest, so it throws away Kings, Queens and the top of a
  short suit before it will part with a 5, and it will gut the very suit `name_trump`
  (bot/mod.rs:135-144) has just chosen as the contract suit (hold K Q J 9 8 7 of a suit and all four
  discards come out of it). Plan D8 promised "four least valuable, keeping suit tops" → score by
  trick-taking value (rank strength, plus the point cards, plus keeping one top per suit) instead of
  by point value alone. Bot quality only; nothing here is illegal or off-rule.

- [minor] crates/hokm-engine/src/bot/search.rs:109-116, 143-144 — `unseen_cards` is "deck minus own
  hand minus played", which still contains the four cards the declarer discarded; `sample` then deals
  the other three seats' counts (36 cards) out of that 40-card pool. For a non-declarer that is a
  correct model (four unseen cards are indeed dead), but the **declarer bot knows its own discard**
  and still samples it as live, so on average ~3.6 of the 36 cards handed to the opponents in every
  sample are cards it knows are out of play, and the same number of real cards are left out of the
  sample. Hard's belief state is therefore wrong precisely for the seat that has to judge the
  contract → let `observe(seat)` carry that seat's own four discards (own information, no leak —
  D3 only forbids exposing them to anyone else) and filter them out of `unseen_cards` when
  `obs.seat` is the declarer.

- [minor] crates/hokm-engine/src/bot/search.rs:191-198 — `rollout` returns *tricks* won, and
  `choose` (line 60-70) maximises that, but a Shelem contract is made on **points** (card points +
  5 a trick), not tricks: seven tricks of 5s and 2s lose to four aces and tens. Plan D8 says hard
  "values points over tricks when its side must reach the bid"; the code has no bid or point term at
  all. Hard still clears the AC-30 floor, so this is strength, not correctness → return the points
  the team takes from the rollout (the observation already carries enough to know its own ledger) or,
  at minimum, weight a trick by the card points in it.

- [minor] crates/hokm-engine/src/bin/sim.rs:187-192 — `no_outcome` and `no_declarer` cannot become
  non-zero: `finish_hand` panics without a declarer (shelem/state.rs:322-324) and always sets
  `shelem: Some(..)`, and a hand that never finishes fails the loop instead. So AC-30's "zero
  auctions without a declarer, zero hands without a summary" is vacuously true and the two columns
  are not evidence of anything → either drop the columns, or make `finish_hand` return
  `Result` and let the counters mean what they say.

- [minor] src/components/AuctionPanel.tsx:28-31 (with src/screens/Match.tsx:155-172) — focus is placed
  on entering the auction (AC-14) and then dropped when the panel unmounts: bidding (especially a
  closing bid that makes the human declarer) leaves `document.activeElement` on `<body>`, and the
  exchange opens with focus nowhere, so a keyboard player must Tab from the top of the document to
  reach the sixteen cards and then the Undo/Confirm pair. Confirming the discard drops focus the same
  way at the lead. AC-40 is still met (everything is a native button), but the phase hand-off is the
  one place the new flow is materially worse than it needs to be → on entering `discard` focus the
  first card of the hand rail (or the panel's `h2`), and on entering `playing` focus the first legal
  card; that is the same `useEffect` shape the auction panel already uses.

- [nit] src/game/announce.ts:150-153 — the "a new match is a fresh board, not a transition" reset keys
  on Hokm's first phase (`trump_call`, hand 1, seq 0), so a replayed **Shelem** match still has the
  finished view compared against the new one. Harmless today (the only sentence that branch can
  produce is a true "your turn to bid"), but the guard should read `view.seq === 0 && view.hand_no
  === 1 && next.current === next.you`-style, or compare `game` + a generation, so it does not depend
  on which game's opening phase happens to be first.

- [nit] crates/hokm-engine/src/api.rs:163, 302 — AC citations are off: `BotTurn`'s presentation
  window and `think_ms` are AC-32, not AC-25/AC-30 (AC-25 is the hand summary, AC-30 the strength
  ladder). The tests cite AC-32 correctly; only the doc strings disagree.

- [nit] crates/hokm-engine/src/shelem/state.rs:125-146 — `act` validates the *action* but not the
  actor: the seat is `self.current`, so a forged client can play a card for a bot's seat if it can
  name a card in that hand. The wire deliberately carries no seat (plan D2), the shipped UI cannot
  reach it (`cardAttrs` gives an illegal card no handler, ipc/cards.ts), and this is exactly the
  shipped Hokm contract, so it is not a regression — recorded only so the "accepted-but-illegal
  action" question has an explicit answer: the engine trusts the local client for *whose* turn it
  is, and nothing else.

## Not checked / follow-ups

- Playwright was not run (it writes screenshots and test-results into the repo). So AC-7 (two rows of
  eight at 360×640), AC-15/36 (phone fit), AC-37 (language switch mid-auction), AC-39/46 (axe, both
  languages, every phase), AC-40 (keyboard-only play of the new phases), AC-41/48 (announcements),
  AC-47 (focus ring) and AC-51/52 (pause) are read, not observed. The specs themselves are honest and
  specific; the two AC-30/AC-33 Rust gates that do not need a browser were run and pass.
- No device verification: AC-34 (airplane mode), AC-35 (screen stays awake through a Shelem auction
  and exchange on Android, via the local `keep-awake` plugin) and TalkBack reading of the auction
  grid, the discard count and the trump-unset pill are not observable here.
- Performance on ARM was not measured. Hard's decision costs 24 sampled deals × every legal card,
  each a ~48-card clone plus a rollout (bot/search.rs:58-70); that is fine in the release sim on this
  machine, but the one place I would expect a slow phone to feel it is a hard declarer choosing its
  lead with 12 legal cards, and it sits behind `think_ms` (350–1500 ms) rather than a measurement.
- The Hokm suite is untouched except the mechanical widening (hokm/state.rs:89-96 action guard,
  `u16` fields, `auction: None`), which I did verify, and the two e2e edits in `e2e/match.spec.ts`
  (a stale-view deal probe and moving the `data-seq` assertion before Escape) are strict
  improvements — but the Hokm e2e run itself was not executed here.
- CSS reviewed only around the new blocks (`auction`, `discard`, `hand--wide`, `header__contract`);
  the wide hand's card width is computed at render (HandRail `boardWidth()`), so a rotation or a
  resize after mount keeps the old step until the next state change — cosmetic, not measured.
