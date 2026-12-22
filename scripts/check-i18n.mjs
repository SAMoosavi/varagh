// T3 gate: (1) no empty dictionary value and no `t('key')` that the dictionary lacks — key-set
// parity itself is TypeScript's job, this catches the runtime shapes TS cannot see; (2) the
// stylesheet speaks logical properties only, so RTL mirrors for free (AC-7, AC-10).
// T4b: game dictionaries in `src/games/*/i18n.ts` are checked the same way: non-empty, en/fa
// parity, no key that shadows the base dictionary or another game, and no orphan key (AC-13).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  )

const lines = (file) => readFileSync(file, 'utf8').split('\n')

const dictEntries = (file) =>
  lines(file).flatMap((line, index) => {
    const match = /^\s*'([\w.-]+)':\s*(.*?),?\s*$/.exec(line)
    return match ? [{ line: index + 1, key: match[1], value: match[2] }] : []
  })

const isQuoted = (value) =>
  (value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))

const gameEntries = (file) => {
  const blocks = { en: new Map(), fa: new Map() }
  let current = null
  lines(file).forEach((line, index) => {
    const start = /^\s*export const (en|fa)\b/.exec(line)
    if (start) {
      current = start[1]
      return
    }
    if (current !== null && /^\}\s*$/.test(line)) {
      current = null
      return
    }
    if (current === null) return
    const match = /^\s*'([\w.-]+)':\s*(.*?),?\s*$/.exec(line)
    if (match) blocks[current].set(match[1], { line: index + 1, value: match[2] })
  })
  return blocks
}

const DICTIONARIES = ['src/i18n/en.ts', 'src/i18n/fa.ts']
const GAME_DICTIONARIES = walk('src/games')
  .filter((file) => /^src\/games\/[^/]+\/i18n\.ts$/.test(file))
  .sort()
const problems = []

for (const file of DICTIONARIES) {
  for (const entry of dictEntries(file)) {
    if (entry.value === "''" || entry.value === '""') {
      problems.push(`${file}:${entry.line}: empty value for '${entry.key}'`)
    }
  }
}

const baseKnown = new Set(dictEntries('src/i18n/en.ts').map((entry) => entry.key))
const known = new Set(baseKnown)
const gameKeys = []

for (const file of GAME_DICTIONARIES) {
  const blocks = gameEntries(file)
  for (const locale of ['en', 'fa']) {
    for (const [key, entry] of blocks[locale]) {
      if (entry.value === "''" || entry.value === '""') {
        problems.push(`${file}:${entry.line}: empty value for '${key}' (${locale})`)
      }
      if (!isQuoted(entry.value)) {
        problems.push(`${file}:${entry.line}: value for '${key}' (${locale}) must be one string`)
      }
    }
  }
  for (const [key, entry] of blocks.en) {
    if (!blocks.fa.has(key)) {
      problems.push(`${file}:${entry.line}: '${key}' is missing from fa`)
    }
    if (baseKnown.has(key)) {
      problems.push(`${file}:${entry.line}: '${key}' duplicates a base dictionary key`)
    }
    if (known.has(key)) {
      problems.push(`${file}:${entry.line}: '${key}' is defined by more than one game`)
    }
    known.add(key)
    gameKeys.push({ file, key })
  }
  for (const [key, entry] of blocks.fa) {
    if (!blocks.en.has(key)) {
      problems.push(`${file}:${entry.line}: '${key}' is missing from en`)
    }
  }
}

const sources = walk('src').filter(
  (file) => /\.tsx?$/.test(file) && !file.startsWith('src/i18n/'),
)
const sourceText = sources
  .filter((file) => !/^src\/games\/[^/]+\/i18n\.ts$/.test(file))
  .map((file) => readFileSync(file, 'utf8'))
  .join('\n')

for (const { file, key } of gameKeys) {
  const quoted = new RegExp(`['"\`]${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`)
  const dot = key.lastIndexOf('.')
  const prefix = dot === -1 ? null : key.slice(0, dot + 1)
  const viaTemplate =
    prefix !== null && sourceText.includes(`${prefix}\${`)
  if (!quoted.test(sourceText) && !viaTemplate) {
    problems.push(`${file}: orphan key '${key}' is never referenced`)
  }
}

for (const file of sources) {
  lines(file).forEach((line, index) => {
    for (const match of line.matchAll(/\bt\(\s*(['"])([^'"]+)\1/g)) {
      if (!known.has(match[2])) {
        problems.push(`${file}:${index + 1}: t('${match[2]}') is not in the dictionary`)
      }
    }
  })
}

const PHYSICAL =
  /margin-left|margin-right|padding-left|padding-right|border-left|border-right|text-align:\s*(left|right)|(?:^|[^-\w])(?:left|right)\s*:/

for (const file of walk('src/styles')) {
  lines(file).forEach((line, index) => {
    if (PHYSICAL.test(line)) problems.push(`${file}:${index + 1}: ${line.trim()}`)
  })
}

if (problems.length > 0) {
  console.error('i18n/RTL gate failed:')
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}
