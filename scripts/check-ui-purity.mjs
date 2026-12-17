// Gate (plans D1/D2): rules live in Rust; the UI only renders the view and forwards actions.
// Gate (design brief): colours in the UI come from tokens.css, never from a literal.
// Gate (AC-5, AC-6): no game name or game branch in shared UI; alive from T2 with a shrinking
// exact-path allowlist. A path leaves the allowlist in the task that extracts it.
// Gate (AC-8): the envelope api.rs holds no fixed-size seat/team array.
//
// Ratchet, not a hole: comparing `suit`/`rank` is legitimate for a renderer that must choose a
// glyph, a colour class or a court figure, so those two patterns are allowed under `src/cards/**`
// only. Legal-move logic (`isLegal`) and rank strength (`rankValue`) stay forbidden everywhere —
// no card code may grow a rule. The colour-literal rule is unchanged.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const unbecoming = [/\.suit\s*===/, /\.rank\s*===/]
const forbidden = [...unbecoming, /\bisLegal\b/, /\brankValue\b/]
const colourLiteral = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/
const gameName = /hokm|shelem|bidel|kot|hakem|penalt|hearts_broken|trump_call|auction|passing|discard/i
const gameBranch = /\bgame\s*[!=]==\s*['"`]/
const fixedArray = /\[(?:u8|u16|u32); *[0-9]+\]/

// Exact paths that still match only because their extraction lands in a later task. Remove one in
// the task that extracts it; a stale entry fails so the list can only shrink.
const GAME_NAME_ALLOWLIST = new Set([
  'src/game/keepAwake.ts', // T3: flat MatchView's live-phase set
  'src/game/useMatch.ts', // T3: flat MatchView's turn-phase loop
  'src/ipc/types.ts', // T3/T7: flat MatchView and shared phase/game unions
  'src/screens/Help.tsx', // T4b–T6b: per-game help sections
  'src/screens/Menu.tsx', // T4b–T6b: per-game menu copy and last-played default
])
// AC-8's Rust half is nonzero today: the flat envelope still carries fixed arrays and T2 does not
// touch Rust. Keep the grep alive with the exact path allowlisted; drop it once the per-game
// payloads own their arrays (T4a–T7).
const RUST_API_FILE = join('crates', 'hokm-engine', 'src', 'api.rs')
const RUST_API_ALLOWLIST = new Set([RUST_API_FILE])

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  )

const scan = (fileList, matches) =>
  fileList.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) =>
        matches.some((pattern) => pattern.test(line)) ? [`${file}:${index + 1}: ${line.trim()}`] : [],
      ),
  )

const fileOf = (hit) => hit.slice(0, hit.indexOf(':'))

const allFiles = files('src')
const isCardCode = (file) => file.startsWith(join('src', 'cards'))
const hits = [
  ...scan(
    allFiles.filter((file) => isCardCode(file)),
    forbidden.filter((pattern) => !unbecoming.includes(pattern)),
  ),
  ...scan(
    allFiles.filter((file) => !isCardCode(file)),
    forbidden,
  ),
]
const colourHits = scan(
  allFiles.filter(
    (file) => ['components', 'screens', 'games'].some((dir) => file.startsWith(join('src', dir))),
  ),
  [colourLiteral],
)
// `src/games/**` is the game folders; `src/game/**` is shared kit and stays in scope.
const sharedFiles = allFiles.filter(
  (file) =>
    ['components', 'screens', 'game', 'ipc'].some((dir) =>
      file.startsWith(`${join('src', dir)}/`),
    ) && !file.startsWith(`${join('src', 'games')}/`),
)
const gameNameHits = scan(sharedFiles, [gameName])
const allowlistedFiles = new Set(gameNameHits.map(fileOf))
const staleAllowlist = [...GAME_NAME_ALLOWLIST].filter((file) => !allowlistedFiles.has(file))
const gameNameBlocked = gameNameHits.filter((hit) => !GAME_NAME_ALLOWLIST.has(fileOf(hit)))
const gameBranchHits = scan(sharedFiles, [gameBranch])
const apiArrayHits = scan([RUST_API_FILE], [fixedArray])
const apiArrayBlocked = apiArrayHits.filter((hit) => !RUST_API_ALLOWLIST.has(fileOf(hit)))
const staleRustAllowlist = [...RUST_API_ALLOWLIST].filter(
  (file) => !apiArrayHits.some((hit) => fileOf(hit) === file),
)

if (hits.length > 0) {
  console.error('UI purity gate failed — rule logic belongs in crates/hokm-engine:')
  for (const hit of hits) console.error(`  ${hit}`)
}

if (colourHits.length > 0) {
  console.error('UI purity gate failed — colour literals belong in src/styles/tokens.css:')
  for (const hit of colourHits) console.error(`  ${hit}`)
}

if (gameNameBlocked.length > 0) {
  console.error('UI purity gate failed — no game name belongs in shared UI (AC-5):')
  for (const hit of gameNameBlocked) console.error(`  ${hit}`)
}

if (staleAllowlist.length > 0) {
  console.error('UI purity gate failed — remove extracted paths from the game-name allowlist:')
  for (const file of staleAllowlist) console.error(`  ${file}`)
}

if (gameBranchHits.length > 0) {
  console.error('UI purity gate failed — no game branch belongs in shared UI (AC-6):')
  for (const hit of gameBranchHits) console.error(`  ${hit}`)
}

if (apiArrayBlocked.length > 0) {
  console.error('UI purity gate failed — no fixed-size seat/team array belongs in api.rs (AC-8):')
  for (const hit of apiArrayBlocked) console.error(`  ${hit}`)
}

if (staleRustAllowlist.length > 0) {
  console.error('UI purity gate failed — remove the shipped api.rs path from the array allowlist:')
  for (const file of staleRustAllowlist) console.error(`  ${file}`)
}

if (
  hits.length > 0 ||
  colourHits.length > 0 ||
  gameNameBlocked.length > 0 ||
  staleAllowlist.length > 0 ||
  gameBranchHits.length > 0 ||
  apiArrayBlocked.length > 0 ||
  staleRustAllowlist.length > 0
) {
  process.exit(1)
}
