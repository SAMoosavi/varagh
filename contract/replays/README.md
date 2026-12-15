# Seeded replays (AC-10)

One committed full match per game **per level**, recorded from the engine before the restructure
began. `crates/hokm-engine/tests/replays.rs` replays each file through today's engine and asserts
every value a rule, a bot or a score change would move: the deal (every hand, every seat), the legal
set at every decision, each bot move, each trick winner, each hand's summary and the match's final
view. Bytes of the wire are not the gate — these values are.

| file | game | seed | matches | size |
|---|---|---|---|---|
| `hokm.json` | Hokm | 42 | 1 per level (easy, normal, hard) | 610 KB |
| `shelem.json` | Shelem | 42 | 1 per level | 858 KB |
| `bidel.json` | Bidel | 42 | 1 per level | 730 KB |

The seed is the one each game's strength test pins (`bots_ac.rs`, `shelem_bots_ac.rs`,
`bidel_bots_ac.rs` all run `--seed 42`). One match per level, not 100 deals: the file must stay
diffable, and the point is the kind of event, not more of them.

## Regenerate

```
cargo run --release --bin sim -- --game hokm   --deals 1 --seed 42 --record contract/replays/hokm.json
cargo run --release --bin sim -- --game shelem --deals 1 --seed 42 --record contract/replays/shelem.json
cargo run --release --bin sim -- --game bidel  --deals 1 --seed 42 --record contract/replays/bidel.json
```

`--deals N` in record mode means N full matches per level, at seeds `S … S+N-1`. Without `--record`
the sim prints the strength table exactly as before. Regenerating is a deliberate commit: if the test
fails after a change, the change moved behaviour and the diff is the evidence.

## Determinism

```
cargo run --release --bin sim -- --game hokm --deals 5 --seed 1 --record /tmp/a.json
cargo run --release --bin sim -- --game hokm --deals 5 --seed 1 --record /tmp/b.json
sha256sum /tmp/a.json /tmp/b.json && cmp /tmp/a.json /tmp/b.json
```

Observed on this tree: both files `2459b90843ae0671f724f34185db1524ba28696a5eaca7302645d8be573ad5ea`,
`cmp` silent. Nothing in the engine is clock-, hash- or thread-dependent: deals and bot choices come
from `Rng` streams derived from `(seed, seq, seat)`, and the one clock read (`seed: None`) is not
reachable from a recorded run.

## The test can fail

Changing one rule value locally proves it. `card_points` in `shelem/scoring.rs` changed from
`Rank::Five => 5` to `6`:

```
cargo test --test replays shelem
# assertion `left == right` failed: shelem Easy hand 1: the hand's summary
#   left: points: [0, 71] … card_points: [68, 36]
#  right: points: [0, 70] … card_points: [65, 35]
```

Reverted; the suite is green again. A bot change fails the same way at the `bot's choice` assertion,
and a rule change that alters a legal set fails at `the legal set`.

## Fixture differ (T3, T7)

The fixture's bytes are compared today; the restructure renames and nests, so T3 and T7 check the
regenerated fixture semantically instead — cards, numbers and string outcomes, ignoring field names,
nesting and key order. Values lost or changed fail; only new fields pass:

```
node scripts/fixture-diff.mjs before.json after.json    # exit 1 on a semantic difference
```

Recorded on this tree: fixture against itself → `semantic differences 0`, exit 0; a copy with one
card and a copy with one score changed → exit 1, naming the step and the value; a copy with every
response renamed and nested → exit 0.

## Gate counts on this tree (2026-12-15, `main` = merge of PR #4)

| gate | command | result |
|---|---|---|
| Rust | `cargo test --workspace` | 151 passed, 0 failed, 4 ignored (release-only strength gates) |
| Rust lint | `cargo clippy --workspace --all-targets -- -D warnings` | clean |
| Rust format | `cargo fmt --all --check` | clean |
| Types | `pnpm exec tsc --noEmit` | clean |
| Lint | `pnpm lint` | clean |
| Unit | `pnpm test` | 90 passed (12 files) |
| Build | `pnpm build` | built |
| e2e | `pnpm e2e` | 69 passed in 6.8 min |
| axe | inside `pnpm e2e` (10 a11y specs) | 31 phase scans, 0 violations, en and fa |

The 151 is 148 + the 3 replay tests: no suite lost a test and no count fell.
