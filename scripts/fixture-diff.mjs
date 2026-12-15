// Semantic differ for two `contract/fixture.json` files (plan T0, risk 2).
//
// Bytes are the wrong gate: the restructure (T3, T7) legitimately renames fields and nests them, so
// `diff contract/fixture.json contract/fixture.json` would scream at every step. This compares what
// AC-10 forbids changing — every card, every number, every string outcome — and ignores field names,
// nesting and key order.
//
//   node scripts/fixture-diff.mjs before.json after.json   # exit 1 on a semantic difference
//
// Use: T3 and T7 regenerate the fixture and run this before committing; a value present in `before`
// and missing in `after` is a rule, bot or scoring change that slipped past the replay test. A value
// only in `after` is a new field and is reported, not failed. The fixture is an array of request /
// response steps, so entries are compared pairwise by index; a reordering of steps is a change.
//
// No dependency: JSON.parse and a multiset per step. A card is a `{rank, suit}` object and counts as
// one value, so a hand's card order may change. Renaming `rank` or `suit` is *not* tolerated: the card
// stops being recognised, its token goes missing and the run fails. That is fail-closed on purpose —
// T3 changes the envelope, not `core::Card`, so a card rename means something else moved too.

import { readFileSync } from 'node:fs';

const [beforePath, afterPath] = process.argv.slice(2);
if (!beforePath || !afterPath) {
  console.error('usage: node scripts/fixture-diff.mjs before.json after.json');
  process.exit(2);
}

const read = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    console.error(`fixture-diff: cannot read ${path}: ${error.message}`);
    process.exit(2);
  }
};

/** One value's three buckets: cards, numbers and string/boolean outcomes. */
function collect(value, out) {
  if (Array.isArray(value)) {
    for (const item of value) collect(item, out);
    return out;
  }
  if (value === null) return out;
  if (typeof value === 'number') out.numbers.push(String(value));
  else if (typeof value === 'string') out.values.push(value);
  else if (typeof value === 'boolean') out.values.push(String(value));
  else if (typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 2 && keys.includes('rank') && keys.includes('suit')) {
      out.cards.push(`${value.rank}:${value.suit}`);
      return out;
    }
    for (const key of keys) collect(value[key], out);
  }
  return out;
}

const empty = () => ({ cards: [], numbers: [], values: [] });

/** `before` minus `after`, per bucket, as `{ removed, added }` of value lists. */
function compare(before, after) {
  const result = { removed: [], added: [] };
  for (const kind of ['cards', 'numbers', 'values']) {
    const remaining = new Map();
    for (const token of after[kind]) remaining.set(token, (remaining.get(token) ?? 0) + 1);
    for (const token of before[kind]) {
      const count = remaining.get(token) ?? 0;
      if (count > 0) remaining.set(token, count - 1);
      else result.removed.push(`${kind === 'values' ? 'value' : kind.slice(0, -1)} ${JSON.stringify(token)}`);
    }
    for (const [token, count] of remaining) {
      for (let i = 0; i < count; i += 1) {
        result.added.push(`${kind === 'values' ? 'value' : kind.slice(0, -1)} ${JSON.stringify(token)}`);
      }
    }
  }
  return result;
}

const before = read(beforePath);
const after = read(afterPath);
const paired = Array.isArray(before) && Array.isArray(after);
const pairs = paired
  ? Array.from({ length: Math.max(before.length, after.length) }, (_, index) => ({
      label: `step ${index}`,
      before: index < before.length ? collect(before[index], empty()) : empty(),
      after: index < after.length ? collect(after[index], empty()) : empty(),
    }))
  : [{ label: 'document', before: collect(before, empty()), after: collect(after, empty()) }];

const report = [];
let differences = 0;
let additions = 0;
for (const pair of pairs) {
  const { removed, added } = compare(pair.before, pair.after);
  differences += removed.length;
  additions += added.length;
  for (const what of removed) report.push(`  ${pair.label}: missing ${what}`);
  for (const what of added) report.push(`  ${pair.label}: added ${what}`);
}

console.log(`fixture-diff: ${beforePath} -> ${afterPath}`);
if (paired) console.log(`  steps ${before.length} -> ${after.length}`);
console.log(`  semantic differences ${differences}, additions ${additions}`);
if (report.length > 0) {
  const shown = report.slice(0, 40);
  for (const line of shown) console.log(line);
  if (report.length > shown.length) console.log(`  … ${report.length - shown.length} more`);
}
if (differences > 0) {
  console.log('fixture-diff: FAIL — a card, a number or an outcome changed');
  process.exit(1);
}
console.log('fixture-diff: PASS — nothing a player sees changed; only names and nesting may differ');
