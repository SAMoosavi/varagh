// T3 gate: (1) no empty dictionary value and no `t('key')` that the dictionary lacks — key-set
// parity itself is TypeScript's job, this catches the runtime shapes TS cannot see; (2) the
// stylesheet speaks logical properties only, so RTL mirrors for free (AC-7, AC-10).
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

const DICTIONARIES = ['src/i18n/en.ts', 'src/i18n/fa.ts']
const problems = []

for (const file of DICTIONARIES) {
  for (const entry of dictEntries(file)) {
    if (entry.value === "''" || entry.value === '""') {
      problems.push(`${file}:${entry.line}: empty value for '${entry.key}'`)
    }
  }
}

const known = new Set(dictEntries('src/i18n/en.ts').map((entry) => entry.key))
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
