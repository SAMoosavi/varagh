// Gate (plans D1/D2): rules live in Rust; the UI only renders the view and forwards actions.
// Gate (design brief): colours in the UI come from tokens.css, never from a literal.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const forbidden = [/\.suit\s*===/, /\.rank\s*===/, /\bisLegal\b/, /\brankValue\b/]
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
const hits = scan(allFiles, forbidden)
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
