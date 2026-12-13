// Gate (plans D1/D2): rules live in Rust; the UI only renders the view and forwards actions.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const forbidden = [/\.suit\s*===/, /\.rank\s*===/, /\bisLegal\b/, /\brankValue\b/]

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  )

const hits = files('src').flatMap((file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, index) =>
      forbidden.some((pattern) => pattern.test(line)) ? [`${file}:${index + 1}: ${line.trim()}`] : [],
    ),
)

if (hits.length > 0) {
  console.error('UI purity gate failed — rule logic belongs in crates/hokm-engine:')
  for (const hit of hits) console.error(`  ${hit}`)
  process.exit(1)
}
