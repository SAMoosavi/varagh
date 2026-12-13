// Gate (plans D1/D2): rules live in Rust; the UI only renders the view and forwards actions.
// Gate (design brief): colours in the UI come from tokens.css, never from a literal.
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
  allFiles.filter((file) => file.startsWith('src/components') || file.startsWith('src/screens')),
  [colourLiteral],
)

if (hits.length > 0) {
  console.error('UI purity gate failed — rule logic belongs in crates/hokm-engine:')
  for (const hit of hits) console.error(`  ${hit}`)
}

if (colourHits.length > 0) {
  console.error('UI purity gate failed — colour literals belong in src/styles/tokens.css:')
  for (const hit of colourHits) console.error(`  ${hit}`)
}

if (hits.length > 0 || colourHits.length > 0) process.exit(1)
