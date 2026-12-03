/**
 * Generates cases/16/catalog.json from the OCPP 1.6 test case document as split in
 * `docs/test-cases/16` (see CASE_SOURCES.md; index.json, CSMS/<id>.md, 00-preambulo.md): the 76 TC_*_CSMS of
 * the OCTT TestCaseDocument for OCPP 1.6 (2025-04), chapter 3 (SUT = Central System).
 *
 *   node tools/gen-catalog16.ts             write catalog.json and print counts
 *   node tools/gen-catalog16.ts --show ID   print the official script of one case (authoring aid)
 *
 * Block = the section of chapter 3 ("04" = 3.4 Core Profile - Remote actions Happy flow); cases
 * live in cases/16/<block>/. OCPP 1.6 has no Part 5: which cases certification requires is in a
 * separate OCA document that is not in the repository, so `certification[].csms` is null and the
 * report shows "-". `profile` is the OCPP 1.6 feature profile of the section.
 *
 * HARNESS_TESTCASES_DIR overrides the location of `docs/test-cases`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SOURCE = join(process.env.HARNESS_TESTCASES_DIR ?? join(HERE, '..', '..', '..', 'docs', 'test-cases'), '16')
const OUT = join(HERE, '..', 'cases', '16', 'catalog.json')

/** OCPP 1.6 feature profile of each section of chapter 3. */
const PROFILE_OF_SECTION: Record<number, string> = {
  14: 'LocalAuthListManagement',
  15: 'FirmwareManagement',
  16: 'FirmwareManagement',
  17: 'Reservation',
  18: 'RemoteTrigger',
  19: 'SmartCharging',
  21: 'Security',
}

interface IndexEntry {
  id: string
  version: string
  role: string
  section: string
  title: string
  source_line: number
  lines: number
}

export interface Catalog16Case {
  id: string
  title: string
  block: string
  blockName: string
  section: string
  useCases: string[]
  reusableStatesBefore: string
  mainSteps: number
  manualActions: string[]
  certification: Array<{ profile: string; csms: null; featureGroup: null; condition: string }>
  inCertificationProgram: boolean
  source: { document: string; file: string; sourceLine: number; printedPages: number[] }
}

function scriptText(id: string): string {
  const file = join(SOURCE, 'CSMS', `${id}.md`)
  const text = readFileSync(file, 'utf8')
  const block = /```text\n([\s\S]*?)```/.exec(text)
  return block ? block[1] : text
}

function blockNames(): Map<number, string> {
  const names = new Map<number, string>()
  const toc = readFileSync(join(SOURCE, '00-preambulo.md'), 'utf8')
  for (const line of toc.split('\n')) {
    const match = /^\s*3\.(\d+)\.\s+(.+?)[\s.]+\d+\s*$/.exec(line)
    if (match && !/^\d/.test(match[2])) names.set(Number(match[1]), match[2].replace(/\s+\.$/, '').trim())
  }
  return names
}

/** Printed page of every line of raw-layout.txt: the "N/170" footer that closes its page. */
function pageOfLine(): (line: number) => number | undefined {
  const lines = readFileSync(join(SOURCE, 'raw-layout.txt'), 'utf8').split('\n')
  const footers: Array<{ line: number; page: number }> = []
  lines.forEach((text, index) => {
    const match = /(\d+)\/170\s*$/.exec(text)
    if (match) footers.push({ line: index + 1, page: Number(match[1]) })
  })
  return (line) => footers.find((footer) => footer.line >= line)?.page
}

function build(): Catalog16Case[] {
  const index = JSON.parse(readFileSync(join(SOURCE, 'index.json'), 'utf8')) as IndexEntry[]
  const names = blockNames()
  const pageOf = pageOfLine()
  return index
    .filter((entry) => entry.role === 'CSMS')
    .map((entry) => {
      const sectionNumber = Number(/^3\.(\d+)/.exec(entry.section)?.[1])
      const text = scriptText(entry.id)
      const before = /Reusable State\(s\):\s*\n((?:\s+- .*\n)*)/.exec(text)?.[1]?.split('\n').map((line) => line.replace(/^\s*-\s*/, '').trim()).filter(Boolean) ?? []
      const steps = [...text.matchAll(/(?:^|\s)(\d+)\. The (?:Charge Point|Central System)/g)].map((match) => Number(match[1]))
      const manual = [...text.matchAll(/Manual Action:\s*(.+)/g)].map((match) => match[1].trim())
      const pages = [pageOf(entry.source_line), pageOf(entry.source_line + entry.lines - 1)].filter((page): page is number => page !== undefined)
      return {
        id: entry.id,
        title: entry.title,
        block: String(sectionNumber).padStart(2, '0'),
        blockName: names.get(sectionNumber) ?? entry.section,
        section: entry.section,
        useCases: [],
        reusableStatesBefore: before.length ? before.join(', ') : 'n/a',
        mainSteps: steps.length ? Math.max(...steps) : 0,
        manualActions: manual,
        certification: [{ profile: PROFILE_OF_SECTION[sectionNumber] ?? 'Core', csms: null, featureGroup: null, condition: '' }],
        inCertificationProgram: false,
        source: { document: 'OCTT-TestCaseDocument-OCPP16-2025-04', file: `docs/test-cases/16/CSMS/${entry.id}.md`, sourceLine: entry.source_line, printedPages: [...new Set(pages)] },
      }
    })
}

const args = process.argv.slice(2)
if (args[0] === '--show') {
  const id = args[1]?.endsWith('_CSMS') ? args[1] : `${args[1]}_CSMS`
  if (!args[1] || !existsSync(join(SOURCE, 'CSMS', `${id}.md`))) {
    process.stderr.write(`Usage: node tools/gen-catalog16.ts --show TC_NNN[_N]_CSMS (no such case: ${id})\n`)
    process.exit(2)
  }
  process.stdout.write(scriptText(id))
} else {
  const cases = build()
  const byBlock: Record<string, number> = {}
  for (const entry of cases) byBlock[entry.block] = (byBlock[entry.block] ?? 0) + 1
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(
    OUT,
    `${JSON.stringify(
      {
        version: '1.6',
        generatedFrom: ['OCPP Compliancy Testing Tool - TestCaseDocument OCPP 1.6 (2025-04), chapter 3 (SUT Central System), split in docs/test-cases/16'],
        note: 'Generated by tools/gen-catalog16.ts. Do not edit by hand. No certification profile document for 1.6 is in the repository: certification[].csms is null.',
        total: cases.length,
        byBlock,
        cases,
      },
      null,
      1,
    )}\n`,
  )
  process.stdout.write(`${cases.length} OCPP 1.6 CSMS cases written to ${OUT}\n${JSON.stringify(byBlock)}\n`)
}
