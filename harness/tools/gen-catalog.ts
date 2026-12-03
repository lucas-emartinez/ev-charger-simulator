/**
 * Generates cases/201/catalog.json from the official documents that you provide (see CASE_SOURCES.md):
 *   - OCPP 2.0.1 Edition 4 Part 6 (test cases): every TC_*_CSMS with title, use cases,
 *     requirements, prerequisites, reusable states, step count and source pages.
 *   - OCPP 2.0.1 Edition 4 Part 5 (certification profiles), chapter 4: profile membership and
 *     whether the case is Mandatory or Conditional for a CSMS.
 *
 *   node tools/gen-catalog.ts            write catalog.json and print counts
 *   node tools/gen-catalog.ts --show ID  print the official script of one case (authoring aid)
 *
 * HARNESS_SPEC_DIR (required) is the directory holding the specification documents.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DOCS = process.env.HARNESS_SPEC_DIR ?? ''
if (!DOCS) {
  console.error('HARNESS_SPEC_DIR is required: set it to the directory with the OCPP specification documents (see CASE_SOURCES.md).')
  process.exit(1)
}
const PART6 = join(DOCS, 'OCPP-Specification', '201', 'OCPP-2.0.1_edition4_part6-testcases.md')
const CORPUS = join(DOCS, 'protocol-corpus-2026-10-06')
const OUT = join(HERE, '..', 'cases', '201', 'catalog.json')

export const BLOCKS: Record<string, string> = {
  A: 'Security',
  B: 'Provisioning',
  C: 'Authorization',
  D: 'Local Authorization List Management',
  E: 'Transactions',
  F: 'Remote Control',
  G: 'Availability',
  H: 'Reservation',
  I: 'Tariff and Cost',
  J: 'Meter Values',
  K: 'Smart Charging',
  L: 'Firmware Management',
  M: 'ISO 15118 Certificate Management',
  N: 'Diagnostics',
  O: 'Display Message',
  P: 'Data Transfer',
}

/** Optional-feature prefixes used in Part 5 conditions, mapped to the feature group they gate. */
const FEATURE_GROUPS: Array<[RegExp, string]> = [
  [/\bLA-\d+/, 'Local Authorization List Management'],
  [/\bR-\d+/, 'Reservation'],
  [/\bDM-\d+/, 'Advanced Device Management'],
  [/\bUI-\d+/, 'Advanced User Interface'],
]

export interface Certification {
  profile: string
  /** M = mandatory, C = conditional, null = not a CSMS conformance test in this profile. */
  csms: 'M' | 'C' | null
  chargingStation: 'M' | 'C' | null
  scenario: string
  condition: string
  featureGroup: string | null
  /** true when Part 5 prints a single M/C and both a _CS and a _CSMS case exist in Part 6. */
  columnAmbiguous: boolean
  part5Page: number
}

export interface CatalogEntry {
  id: string
  title: string
  block: string
  blockName: string
  useCases: string[]
  requirements: string
  prerequisites: string
  reusableStatesBefore: string
  mainSteps: number
  manualActions: string[]
  manualValidation: boolean
  certification: Certification[]
  inCertificationProgram: boolean
  source: { document: string; pdfPages: number[]; printedPages: number[]; lineStart: number; lineEnd: number }
}

const NOISE = /^(<\/?details>|<summary>.*|---|!\[Page.*|Edition 4, .*|\*OCPP 2\.0\.1 Edition 4.*|Part 6 - Test Cases)$/

function clean(line: string): string {
  return line.replace(/\*+/g, '').replace(/\s+/g, ' ').trim()
}

interface RawCase {
  id: string
  lines: string[]
  lineStart: number
  lineEnd: number
  pdfPages: Set<number>
  printedPages: Set<number>
}

function splitCases(text: string): { cases: RawCase[]; csIds: Set<string>; csmsIds: Set<string> } {
  const lines = text.split('\n')
  const cases: RawCase[] = []
  const csIds = new Set<string>()
  const csmsIds = new Set<string>()
  let current: RawCase | null = null
  let pdfPage = 0
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const page = /^## Page (\d+)/.exec(line)
    if (page) pdfPage = Number(page[1])
    const anyHeading = /^\*\*(TC_[A-Z]_\d+_(CSMS|CS)): /.exec(line)
    if (anyHeading) (anyHeading[2] === 'CSMS' ? csmsIds : csIds).add(anyHeading[1])
    const endsCase = anyHeading || /^\*\*(Reusable states|Memory states)\*\*$/.test(line)
    if (endsCase && current) {
      current.lineEnd = index
      cases.push(current)
      current = null
    }
    if (anyHeading && anyHeading[2] === 'CSMS') {
      current = { id: anyHeading[1], lines: [], lineStart: index + 1, lineEnd: index + 1, pdfPages: new Set(), printedPages: new Set() }
    }
    if (!current) continue
    if (pdfPage) current.pdfPages.add(pdfPage)
    const printed = /^(\d+)\/914$/.exec(line.trim())
    if (printed) {
      current.printedPages.add(Number(printed[1]))
      continue
    }
    if (line.trim() === '' || NOISE.test(line.trim()) || /^## Page/.test(line)) continue
    current.lines.push(line)
  }
  if (current) {
    current.lineEnd = lines.length
    cases.push(current)
  }
  return { cases, csIds, csmsIds }
}

function section(lines: string[], start: RegExp, end: RegExp): string[] {
  const from = lines.findIndex((line) => start.test(line))
  if (from < 0) return []
  const rest = lines.slice(from + 1)
  const to = rest.findIndex((line) => end.test(line))
  return to < 0 ? rest : rest.slice(0, to)
}

function parseCase(raw: RawCase): Omit<CatalogEntry, 'certification' | 'inCertificationProgram'> {
  const { lines } = raw
  const title = section(lines, /^\*\*Test case name\*\*$/, /^\*\*Test case Id\*\*$/).map(clean).join(' ')
  const useCases = section(lines, /^\*\*Use case Id\(s\)\*\*$/, /^\*\*Requirement\(s\)\*\*$/)
    .map(clean)
    .join(' ')
    .split(/[,&]|\band\b/)
    .map((part) => part.trim())
    .filter((part) => part && part.toLowerCase() !== 'n/a')
  const requirements = section(lines, /^\*\*Requirement\(s\)\*\*$/, /^\*\*System under test\*\*$/).map(clean).join(' ')
  const prerequisites = section(lines, /^\*\*Prerequisite\(s\)\*\*$/, /^\*\*Before \(Preparations\)\*\*$/).map(clean).join(' ')
  const reusable = section(lines, /^\*\*Reusable State\(s\):\*\*$/, /^\*\*Main/).map(clean).join(' ')
  const main = section(lines, /^\*\*Main/, /^\*\*Post scenario validations:?\*\*$/)
  const toolAt = main.findIndex((line) => /^\*\*Tool validations\*\*$/.test(line))
  const scenario = toolAt < 0 ? main : main.slice(0, toolAt)
  const stepNumbers = new Set<number>()
  for (const line of scenario) {
    const step = /^\*\*\s*(\d+)\.?\s*\*\*\.?/.exec(line)
    if (step) stepNumbers.add(Number(step[1]))
  }
  const manualActions: string[] = []
  for (let index = 0; index < scenario.length; index++) {
    if (/Manual Action:|Manually /i.test(scenario[index])) {
      let action = clean(scenario[index])
      // Manual actions frequently wrap over the following line(s).
      while (index + 1 < scenario.length && !/^\*\*\s*\d+\.?\s*\*\*/.test(scenario[index + 1]) && !/^Note/.test(scenario[index + 1]) && action.length < 300 && !/[.:]$/.test(action)) {
        action += ' ' + clean(scenario[++index])
      }
      manualActions.push(action)
    }
  }
  const post = section(lines, /^\*\*Post scenario validations:?\*\*$/, /^$a/).map(clean).join(' ')
  const block = raw.id[3]
  return {
    id: raw.id,
    title,
    block,
    blockName: BLOCKS[block] ?? block,
    useCases,
    requirements,
    prerequisites,
    reusableStatesBefore: reusable,
    mainSteps: stepNumbers.size,
    manualActions,
    manualValidation: /Manually validate|manually verify/i.test(post),
    source: {
      document: 'OCPP-2.0.1_edition4_part6-testcases',
      pdfPages: [...raw.pdfPages].sort((a, b) => a - b),
      printedPages: [...raw.printedPages].sort((a, b) => a - b),
      lineStart: raw.lineStart,
      lineEnd: raw.lineEnd,
    },
  }
}

function parsePart5(csIds: Set<string>, csmsIds: Set<string>): Map<string, Certification[]> {
  const result = new Map<string, Certification[]>()
  const dirName = readdirSync(CORPUS).find((name) => name.startsWith('OCPP-2-0-1-edition4-part5-certification-profiles'))
  if (!dirName) throw new Error('Part 5 page corpus not found')
  const dir = join(CORPUS, dirName)
  const pages = readdirSync(dir).filter((name) => /^page-\d+\.md$/.test(name)).sort()
  let profile = ''
  let last: Certification | null = null
  for (const pageFile of pages) {
    const pageNumber = Number(/page-(\d+)/.exec(pageFile)?.[1])
    // Each corpus page has a single '## ' heading; the extracted page text follows it.
    const body = readFileSync(join(dir, pageFile), 'utf8').split(/^## .*$/m)[1] ?? ''
    for (const rawLine of body.split('\n')) {
      const line = rawLine.trim()
      const heading = /^4\.\d+\. Test Cases (.+?)\s*$/.exec(line)
      if (heading && !/\. \. \./.test(line)) {
        profile = heading[1].replace(/\s+Support$/i, ' Support').trim()
        last = null
        continue
      }
      if (/^Chapter 5\./.test(line)) {
        profile = ''
        last = null
      }
      if (!profile) continue
      const row = /^TC_([A-Z])_(\d+)\s+(.*)$/.exec(line)
      if (!row) {
        // Continuation of the previous row's condition/remark column.
        if (last && line && !/^(Edition 4|OCPP 2\.0\.1 Edition|Related features|TC Id|Conf\.|for$|for CSMS|Charging$|Station$|Condition|Feature)/.test(line)) {
          last.condition = `${last.condition} ${line}`.trim()
        }
        continue
      }
      const base = `TC_${row[1]}_${row[2]}`
      const rest = row[3]
      const flags = /(?:^|\s)([MC])(?:\s+([MC]))?(?=\s|$)/.exec(rest)
      const scenario = (flags ? rest.slice(0, flags.index) : rest).trim()
      const condition = flags ? rest.slice(flags.index + flags[0].length).trim() : ''
      const hasCs = csIds.has(`${base}_CS`)
      const hasCsms = csmsIds.has(`${base}_CSMS`)
      let cs: 'M' | 'C' | null = null
      let csms: 'M' | 'C' | null = null
      let ambiguous = false
      if (flags && flags[2]) {
        cs = flags[1] as 'M' | 'C'
        csms = flags[2] as 'M' | 'C'
      } else if (flags) {
        const only = flags[1] as 'M' | 'C'
        if (hasCsms && !hasCs) csms = only
        else if (hasCs && !hasCsms) cs = only
        else if (hasCs && hasCsms) {
          // The extracted text lost the column of a single flag. Part 5 conditions written
          // "For CSMS:" / "CSMS:" settle it; otherwise it stays flagged for manual review.
          ambiguous = true
          if (/^(For )?CSMS\b/i.test(condition)) csms = only
          else if (/^(For )?(CS|Charging Station)\b/i.test(condition)) cs = only
        }
      }
      const entry: Certification = {
        profile,
        csms,
        chargingStation: cs,
        scenario,
        condition,
        featureGroup: null,
        columnAmbiguous: ambiguous,
        part5Page: pageNumber,
      }
      last = entry
      const list = result.get(base) ?? []
      list.push(entry)
      result.set(base, list)
    }
  }
  for (const list of result.values()) {
    for (const entry of list) {
      entry.condition = entry.condition.replace(/\s+/g, ' ').trim()
      entry.featureGroup = FEATURE_GROUPS.find(([pattern]) => pattern.test(entry.condition))?.[1] ?? null
    }
  }
  return result
}

function build(): CatalogEntry[] {
  if (!existsSync(PART6)) throw new Error(`Part 6 not found at ${PART6}`)
  const { cases, csIds, csmsIds } = splitCases(readFileSync(PART6, 'utf8'))
  const part5 = parsePart5(csIds, csmsIds)
  return cases.map((raw) => {
    const parsed = parseCase(raw)
    const certification = part5.get(raw.id.replace(/_CSMS$/, '')) ?? []
    return {
      ...parsed,
      certification,
      inCertificationProgram: certification.length > 0,
    }
  })
}

function show(id: string): void {
  const { cases } = splitCases(readFileSync(PART6, 'utf8'))
  const found = cases.find((entry) => entry.id === id)
  if (!found) {
    process.stderr.write(`No such case: ${id}\n`)
    process.exitCode = 1
    return
  }
  process.stdout.write(`# ${id}  (Part 6 lines ${found.lineStart}-${found.lineEnd}, PDF pages ${[...found.pdfPages].join(', ')})\n`)
  process.stdout.write(found.lines.join('\n') + '\n')
}

const showAt = process.argv.indexOf('--show')
if (showAt > 0) {
  show(process.argv[showAt + 1])
} else {
  const entries = build()
  mkdirSync(dirname(OUT), { recursive: true })
  const byBlock: Record<string, number> = {}
  for (const entry of entries) byBlock[entry.block] = (byBlock[entry.block] ?? 0) + 1
  const catalog = {
    version: '2.0.1',
    generatedFrom: [
      'OCPP 2.0.1 Edition 4 Part 6 - Test Cases (2025-12-03)',
      'OCPP 2.0.1 Edition 4 Part 5 - Certification Profiles (2025-12-03), chapter 4',
    ],
    note: 'Generated by tools/gen-catalog.ts. Do not edit by hand. Part 5 columns come from extracted text: entries with columnAmbiguous=true need a look at the PDF.',
    total: entries.length,
    byBlock,
    cases: entries,
  }
  writeFileSync(OUT, JSON.stringify(catalog, null, 2) + '\n')
  const inProgram = entries.filter((entry) => entry.inCertificationProgram).length
  const mandatory = entries.filter((entry) => entry.certification.some((c) => c.csms === 'M')).length
  const conditional = entries.filter((entry) => !entry.certification.some((c) => c.csms === 'M') && entry.certification.some((c) => c.csms === 'C')).length
  const ambiguous = entries.filter((entry) => entry.certification.some((c) => c.columnAmbiguous)).length
  process.stdout.write(`cases: ${entries.length}\n`)
  process.stdout.write(`by block: ${Object.entries(byBlock).map(([k, v]) => `${k}=${v}`).join(' ')}\n`)
  process.stdout.write(`listed in Part 5 chapter 4: ${inProgram}; CSMS mandatory: ${mandatory}; CSMS conditional only: ${conditional}; single-flag rows needing PDF check: ${ambiguous}\n`)
  const profiles: Record<string, number> = {}
  for (const entry of entries) for (const c of entry.certification) profiles[c.profile] = (profiles[c.profile] ?? 0) + 1
  process.stdout.write(`by Part 5 section: ${JSON.stringify(profiles)}\n`)
  process.stdout.write(`written: ${OUT}\n`)
}
