// T3 gate: (1) no empty dictionary value and no `t('key')` that the dictionary lacks — key-set
// parity itself is TypeScript's job, this catches the runtime shapes TS cannot see; game strings
// live in `src/games/*/i18n.ts` as `{ en, fa }` partials (plan D6), so those files are scanned too;
// (2) the stylesheet speaks logical properties only, so RTL mirrors for free (AC-7, AC-10).
// T4b: game dictionaries are checked the same way: non-empty, one string per value, en/fa parity,
// no key that shadows the base dictionary or another game, and no orphan key (AC-13).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  )

const lines = (file) => readFileSync(file, 'utf8').split('\n')

const isQuoted = (value) =>
  (value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))

// A value may wrap onto the next line when it is long; join continuation lines so the string
// checks below see the whole value.
const dictEntries = (fileLines) => {
  const entries = []
  for (let index = 0; index < fileLines.length; index += 1) {
    const match = /^\s*'([\w.-]+)':\s*(.*?),?\s*$/.exec(fileLines[index])
    if (!match) continue
    const line = index + 1
    let value = match[2]
    while (!isQuoted(value) && index + 1 < fileLines.length) {
      const next = fileLines[index + 1].trim()
      if (next === '' || next.startsWith('//') || /^'[\w.-]+':/.test(next)) break
      index += 1
      value = (value === '' ? '' : `${value} `) + next.replace(/,?$/, '')
    }
    entries.push({ line, key: match[1], value: value.replace(/,$/, '') })
  }
  return entries
}

// A game partial holds both languages in one file; the shared base uses one file per language.
const splitGamePartial = (file) => {
  const fileLines = lines(file)
  const boundary = fileLines.findIndex((line) => /^export const fa\b/.test(line))
  if (boundary === -1) return { en: dictEntries(fileLines), fa: [] }
  return {
    en: dictEntries(fileLines.slice(0, boundary)),
    fa: dictEntries(fileLines.slice(boundary)).map((entry) => ({
      ...entry,
      line: entry.line + boundary,
    })),
  }
}

const gamePartials = readdirSync('src/games', { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join('src/games', entry.name, 'i18n.ts'))
  .filter((file) => existsSync(file))

const problems = []

const keysOf = (file, entries) => {
  for (const entry of entries) {
    if (entry.value === "''" || entry.value === '""') {
      problems.push(`${file}:${entry.line}: empty value for '${entry.key}'`)
    }
  }
  return new Set(entries.map((entry) => entry.key))
}

const sharedEn = keysOf('src/i18n/en.ts', dictEntries(lines('src/i18n/en.ts')))
const sharedFa = keysOf('src/i18n/fa.ts', dictEntries(lines('src/i18n/fa.ts')))
for (const key of sharedFa) if (!sharedEn.has(key)) problems.push(`en is missing '${key}'`)
for (const key of sharedEn) if (!sharedFa.has(key)) problems.push(`fa is missing '${key}'`)

const known = new Set(sharedEn)
const knownFa = new Set(sharedFa)
const gameKeys = []

for (const file of gamePartials) {
  const { en, fa } = splitGamePartial(file)
  for (const [locale, entries] of [['en', en], ['fa', fa]]) {
    for (const entry of entries) {
      if (!isQuoted(entry.value)) {
        problems.push(`${file}:${entry.line}: value for '${entry.key}' (${locale}) must be one string`)
      }
    }
  }
  const localEn = keysOf(file, en)
  const localFa = keysOf(file, fa)
  for (const key of localEn) {
    if (known.has(key)) problems.push(`${file}: '${key}' is already in the shared dictionary`)
    known.add(key)
    gameKeys.push({ file, key })
  }
  for (const key of localFa) {
    if (knownFa.has(key)) problems.push(`${file}: '${key}' is already in the shared fa dictionary`)
    knownFa.add(key)
  }
  for (const key of localEn) if (!localFa.has(key)) problems.push(`${file}: '${key}' is missing from fa`)
  for (const key of localFa) if (!localEn.has(key)) problems.push(`${file}: '${key}' is missing from en`)
}

const sources = walk('src').filter((file) => /\.tsx?$/.test(file) && !file.startsWith('src/i18n/'))
const sourceText = sources
  .filter((file) => !/^src\/games\/[^/]+\/i18n\.ts$/.test(file))
  .map((file) => readFileSync(file, 'utf8'))
  .join('\n')

for (const { file, key } of gameKeys) {
  const quoted = new RegExp(`['"\`]${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`)
  const dot = key.lastIndexOf('.')
  const prefix = dot === -1 ? null : key.slice(0, dot + 1)
  const viaTemplate = prefix !== null && sourceText.includes(`${prefix}\${`)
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

for (const file of walk('src').filter((path) => /\.css$/.test(path))) {
  lines(file).forEach((line, index) => {
    if (PHYSICAL.test(line)) problems.push(`${file}:${index + 1}: ${line.trim()}`)
  })
}

if (problems.length > 0) {
  console.error('i18n/RTL gate failed:')
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}
