// T3 gate: (1) no empty dictionary value and no `t('key')` that the dictionary lacks — key-set
// parity itself is TypeScript's job, this catches the runtime shapes TS cannot see; (2) the
// stylesheet speaks logical properties only, so RTL mirrors for free (AC-7, AC-10).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  )

const lines = (file) => readFileSync(file, 'utf8').split('\n')

const dictEntriesIn = (file, fileLines) =>
  fileLines.flatMap((line, index) => {
    const match = /^\s*'([\w.-]+)':\s*(.*?),?\s*$/.exec(line)
    return match ? [{ file, line: index + 1, key: match[1], value: match[2] }] : []
  })

const dictEntries = (file) => dictEntriesIn(file, lines(file))

// Each extracted game owns its dictionary in `src/games/<id>/i18n.ts` (plan D6); its keys are
// part of the one dictionary `t()` reads, so both the empty-value check and the known-key set
// include it.
const GAME_DICTIONARIES = readdirSync('src/games', { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join('src', 'games', entry.name, 'i18n.ts'))
  .filter((file) => existsSync(file))

const DICTIONARIES = ['src/i18n/en.ts', 'src/i18n/fa.ts', ...GAME_DICTIONARIES]
const problems = []

for (const file of DICTIONARIES) {
  for (const entry of dictEntries(file)) {
    if (entry.value === "''" || entry.value === '""') {
      problems.push(`${file}:${entry.line}: empty value for '${entry.key}'`)
    }
  }
}

// A game's two dictionaries share one file, so the script checks their key parity (the `Record`
// type in the game file catches a missing fa value at build time; this catches a stray extra key).
for (const file of GAME_DICTIONARIES) {
  const fileLines = lines(file)
  const enStart = fileLines.findIndex((line) => /^export const \w+En\b/.test(line))
  const faStart = fileLines.findIndex((line) => /^export const \w+Fa\b/.test(line))
  if (enStart < 0 || faStart < 0) {
    problems.push(`${file}: expected <game>En and <game>Fa dictionaries`)
    continue
  }
  const keysOf = (start, end) =>
    dictEntriesIn(file, fileLines.slice(start, end))
      .map((entry) => entry.key)
      .sort()
  const enKeys = keysOf(enStart, faStart)
  const faKeys = keysOf(faStart, fileLines.length)
  if (JSON.stringify(enKeys) !== JSON.stringify(faKeys)) {
    problems.push(`${file}: en and fa key sets differ`)
  }
}

const known = new Set(
  ['src/i18n/en.ts', ...GAME_DICTIONARIES].flatMap((file) =>
    dictEntries(file).map((entry) => entry.key),
  ),
)
const sources = walk('src').filter((file) => /\.tsx?$/.test(file) && !file.startsWith('src/i18n/'))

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
