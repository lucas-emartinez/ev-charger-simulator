/**
 * Scaffolds a case file from the catalog and prints the official script next to it.
 *
 *   node tools/new-case.ts TC_G_03_CSMS      OCPP 2.0.1 -> cases/201/G/TC_G_03_CSMS.ts
 *   node tools/new-case.ts TC_010_CSMS       OCPP 1.6   -> cases/16/04/TC_010_CSMS.ts (section 3.4)
 *
 * Creates the case with the header filled in and a `run` that reports ERROR until it is
 * written, so an unfinished scaffold can never look like a result.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const id = process.argv[2]
if (id && /^TC_\d{3}(?:_\d+)?_CSMS$/.test(id)) {
  scaffold16(id)
  process.exit(0)
}
if (!id || !/^TC_[A-Z]_\d+_CSMS$/.test(id)) {
  process.stderr.write('Usage: node tools/new-case.ts TC_X_NN_CSMS | TC_NNN[_N]_CSMS\n')
  process.exit(2)
}
const catalog = JSON.parse(readFileSync(join(HERE, '..', 'cases', '201', 'catalog.json'), 'utf8')) as {
  cases: Array<{
    id: string
    title: string
    block: string
    useCases: string[]
    requirements: string
    prerequisites: string
    reusableStatesBefore: string
    certification: Array<{ profile: string; csms: string | null; featureGroup: string | null }>
    source: { printedPages: number[] }
  }>
}
const entry = catalog.cases.find((candidate) => candidate.id === id)
if (!entry) {
  process.stderr.write(`${id} is not in the OCPP 2.0.1 catalog\n`)
  process.exit(1)
}
const file = join(HERE, '..', 'cases', '201', entry.block, `${id}.ts`)
if (existsSync(file)) {
  process.stderr.write(`${file} already exists\n`)
  process.exit(1)
}
const before = /State is \*?(\w+)/.exec(entry.reusableStatesBefore)?.[1]
const profile = entry.certification[0]?.featureGroup ?? entry.certification[0]?.profile ?? 'not in the certification program'
const text = `/**
 * ${id} — ${entry.title}
 * OCPP 2.0.1 Edition 4 Part 6, printed page ${entry.source.printedPages.join('-')}. Use case(s) ${entry.useCases.join(', ') || 'n/a'}.
 * Requirement(s): ${entry.requirements || 'n/a'}
 * Prerequisite(s): ${entry.prerequisites || 'n/a'}
 * Before - Reusable State(s): ${entry.reusableStatesBefore || 'N/a'}
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: '${id}',
  title: ${JSON.stringify(entry.title)},
  profile: ${JSON.stringify(profile)},
  versions: ['2.0.1'],
  ${before ? `before: '${before}',` : `// before: 'Booted',`}
  async run(t) {
    // TODO: one t.step / t.csmsCall per numbered step of the official script.
    throw new Error('${id} is scaffolded but not written yet')
  },
})
`
mkdirSync(dirname(file), { recursive: true })
writeFileSync(file, text)
process.stdout.write(`created ${file}\n\n`)
process.stdout.write(execFileSync('node', [join(HERE, 'gen-catalog.ts'), '--show', id], { encoding: 'utf8' }))

function scaffold16(caseId: string): void {
  const catalog16 = JSON.parse(readFileSync(join(HERE, '..', 'cases', '16', 'catalog.json'), 'utf8')) as {
    cases: Array<{ id: string; title: string; block: string; blockName: string; section: string; reusableStatesBefore: string; certification: Array<{ profile: string }>; source: { printedPages: number[] } }>
  }
  const entry16 = catalog16.cases.find((candidate) => candidate.id === caseId)
  if (!entry16) {
    process.stderr.write(`${caseId} is not in the OCPP 1.6 catalog (node tools/gen-catalog16.ts)\n`)
    process.exit(1)
  }
  const target = join(HERE, '..', 'cases', '16', entry16.block, `${caseId}.ts`)
  if (existsSync(target)) {
    process.stderr.write(`${target} already exists\n`)
    process.exit(1)
  }
  const state = ['Booted', 'Authorized', 'Charging'].find((name) => entry16.reusableStatesBefore === name)
  const body = `/**
 * ${caseId} — ${entry16.title}
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section ${entry16.section}, printed page ${entry16.source.printedPages.join('-')}.
 * Feature profile: ${entry16.certification[0]?.profile ?? 'Core'}. Before - Reusable State(s): ${entry16.reusableStatesBefore}
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: '${caseId}',
  title: ${JSON.stringify(entry16.title)},
  profile: ${JSON.stringify(entry16.certification[0]?.profile ?? 'Core')},
  versions: ['1.6'],
  ${state ? `before: '${state}',` : `// before: 'Booted',`}
  async run(t) {
    // TODO: one t.step / t.csmsCall per numbered step of the official script.
    throw new Error('${caseId} is scaffolded but not written yet')
  },
})
`
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, body)
  process.stdout.write(`created ${target}\n\n`)
  process.stdout.write(execFileSync('node', [join(HERE, 'gen-catalog16.ts'), '--show', caseId], { encoding: 'utf8' }))
}
