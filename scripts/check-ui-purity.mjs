// Gate (plans D1/D2): rules live in Rust; the UI only renders the view and forwards actions.
// Gate (design brief): colours in the UI come from tokens.css, never from a literal.
// Gate (AC-5, AC-6): no game name or game branch in shared UI; alive from T2 with a shrinking
// exact-path allowlist. A path leaves the allowlist in the task that extracts it.
// Gate (AC-5, I1): no game name in shared Rust either — only the game folders, games.rs and the
// lib.rs module manifest may name one. Comments count, so the gate sees every production line.
// Gate (AC-8, I2): the envelope api.rs holds no fixed-size seat/team array, no Seat, and its View
// struct holds no Option; lib.rs holds no crate-root constant or static.
//
// Ratchet, not a hole: comparing `suit`/`rank` is legitimate for a renderer that must choose a
// glyph, a colour class or a court figure, so those two patterns are allowed under `src/cards/**`
// only. Legal-move logic (`isLegal`) and rank strength (`rankValue`) stay forbidden everywhere —
// no card code may grow a rule. The colour-literal rule is unchanged.
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'

const unbecoming = [/\.suit\s*===/, /\.rank\s*===/]
const forbidden = [...unbecoming, /\bisLegal\b/, /\brankValue\b/]
const colourLiteral = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/
const gameName = /hokm|shelem|bidel|pasur|kot|hakem|penalt|hearts_broken|trump_call|auction|passing|discard/i
const gameBranch = /\bgame\s*[!=]==\s*['"`]/
const fixedArray = /\[(?:u8|u16|u32); *[0-9]+\]/

// Exact paths that still match only because their extraction lands in a later task. Remove one in
// the task that extracts it; a stale entry fails so the list can only shrink.
const GAME_NAME_ALLOWLIST = new Set()
// T7 emptied this allowlist: the per-game payloads own their arrays, so api.rs is clean. The stale
// check below stays so an entry cannot come back unnoticed.
const RUST_SRC = join('crates', 'hokm-engine', 'src')
const RUST_API_FILE = join(RUST_SRC, 'api.rs')
const RUST_LIB_FILE = join(RUST_SRC, 'lib.rs')
const RUST_API_ALLOWLIST = new Set()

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

// Rust test modules live inside their file and may name games; the shared-file gate reads only the
// production lines before `#[cfg(test)]`.
const productionLines = (file) => {
  const lines = readFileSync(file, 'utf8').split('\n')
  const testAt = lines.findIndex((line) => /^#\[cfg\(test\)\]/.test(line))
  return testAt === -1 ? lines : lines.slice(0, testAt)
}

const scanProduction = (fileList, matches) =>
  fileList.flatMap((file) =>
    productionLines(file).flatMap((line, index) =>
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
// AC-6 covers every shared TS file, not only the four shared-UI folders: the shell (App,
// Match) must not branch on a game id either. Tests narrow fixture states, so they stay out.
const sharedTs = allFiles.filter(
  (file) =>
    /\.tsx?$/.test(file) &&
    !file.startsWith(`${join('src', 'games')}/`) &&
    !file.startsWith(`${join('src', 'test')}/`),
)
const gameBranchHits = scan(sharedTs, [gameBranch])
const rustFiles = files(RUST_SRC).filter((file) => file.endsWith('.rs'))
const rustSharedFiles = rustFiles.filter((file) => {
  const rel = file.slice(RUST_SRC.length + 1).split(sep).join('/')
  return (
    !['hokm/', 'shelem/', 'bidel/', 'pasur/'].some((dir) => rel.startsWith(dir)) &&
    rel !== 'games.rs' &&
    rel !== 'lib.rs' &&
    !rel.startsWith('bin/')
  )
})
const rustGameNameHits = scanProduction(rustSharedFiles, [gameName])
const apiArrayHits = scan([RUST_API_FILE], [fixedArray])
const apiArrayBlocked = apiArrayHits.filter((hit) => !RUST_API_ALLOWLIST.has(fileOf(hit)))
const staleRustAllowlist = [...RUST_API_ALLOWLIST].filter(
  (file) => !apiArrayHits.some((hit) => fileOf(hit) === file),
)
const apiSeatHits = scanProduction([RUST_API_FILE], [/\bSeat\b/])
const apiView = productionLines(RUST_API_FILE)
const viewStart = apiView.findIndex((line) => /^pub struct View \{/.test(line))
const viewLines =
  viewStart === -1 ? [] : apiView.slice(viewStart + 1, apiView.findIndex((line, index) => index > viewStart && line === '}'))
const viewBlockHits =
  viewStart === -1
    ? [`${RUST_API_FILE}: pub struct View not found`]
    : viewLines.flatMap((line) =>
        [/\bOption\b/, /\bSeat\b/, fixedArray].some((pattern) => pattern.test(line))
          ? [`${RUST_API_FILE}: View field: ${line.trim()}`]
          : [],
      )
const libConstHits = scan([RUST_LIB_FILE], [/\b(?:pub\s+)?(?:const|static)\b/])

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

if (rustGameNameHits.length > 0) {
  console.error('UI purity gate failed — no game name belongs in shared Rust (AC-5, I1):')
  for (const hit of rustGameNameHits) console.error(`  ${hit}`)
}

if (apiSeatHits.length > 0) {
  console.error('UI purity gate failed — api.rs must not name Seat (AC-8, I2):')
  for (const hit of apiSeatHits) console.error(`  ${hit}`)
}

if (viewBlockHits.length > 0) {
  console.error('UI purity gate failed — View holds no Option, Seat or fixed array (AC-8, I2):')
  for (const hit of viewBlockHits) console.error(`  ${hit}`)
}

if (libConstHits.length > 0) {
  console.error('UI purity gate failed — no crate-root constants belong in lib.rs (AC-11):')
  for (const hit of libConstHits) console.error(`  ${hit}`)
}

if (
  hits.length > 0 ||
  colourHits.length > 0 ||
  gameNameBlocked.length > 0 ||
  staleAllowlist.length > 0 ||
  gameBranchHits.length > 0 ||
  apiArrayBlocked.length > 0 ||
  staleRustAllowlist.length > 0 ||
  rustGameNameHits.length > 0 ||
  apiSeatHits.length > 0 ||
  viewBlockHits.length > 0 ||
  libConstHits.length > 0
) {
  process.exit(1)
}
