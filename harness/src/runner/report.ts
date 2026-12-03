/**
 * Report writers: JUnit XML (CI), CSV (spreadsheets), Markdown (humans), JSON (tools) and one
 * message-exchange log per case as evidence.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Verdict } from '../dsl/verdict.ts'
import type { OcppVersion } from '../versions/index.ts'
import { ExchangeLog } from '../station/exchange.ts'
import type { CaseResult, RunSummary } from './run.ts'

const xml = (value: unknown): string =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Characters XML 1.0 cannot carry.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

const csv = (value: unknown): string => {
  const text = value === undefined || value === null ? '' : typeof value === 'string' ? value : JSON.stringify(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const json = (value: unknown): string => (value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value))

function renderExchange(result: CaseResult, limit?: number): string {
  const log = new ExchangeLog()
  log.entries.push(...result.exchange)
  return log.render(limit ?? result.exchange.length)
}

function detail(result: CaseResult): string {
  const lines = [`verdict: ${result.verdict}`, `reason: ${result.reason}`]
  if (result.step !== undefined) lines.push(`step: ${result.step}`)
  if (result.expected !== undefined) lines.push(`expected: ${json(result.expected)}`)
  if (result.received !== undefined) lines.push(`received: ${json(result.received)}`)
  for (const extra of result.additionalFailures) lines.push(`also: ${extra.message}`)
  for (const note of result.notes) lines.push(`note: ${note}`)
  if (result.stationId) lines.push(`station: ${result.stationId} (charger ${result.chargerId}, security profile ${result.securityProfile})`)
  return lines.join('\n')
}

export function junit(summary: RunSummary): string {
  const byBlock = new Map<string, CaseResult[]>()
  for (const result of summary.results) byBlock.set(result.block, [...(byBlock.get(result.block) ?? []), result])
  const suites = [...byBlock.entries()].map(([block, results]) => {
    const cases = results.map((result) => {
      const head = `    <testcase classname="ocpp${summary.version}.${block}" name="${xml(`${result.id} ${result.title}`)}" time="${(result.durationMs / 1000).toFixed(3)}">`
      const body = `${detail(result)}\n\n--- message exchange ---\n${renderExchange(result, 120)}`
      let inner = ''
      if (result.verdict === 'FAIL') inner = `      <failure type="FAIL" message="${xml(result.reason)}">${xml(body)}</failure>`
      else if (result.verdict === 'ERROR') inner = `      <error type="HARNESS_ERROR" message="${xml(result.reason)}">${xml(body)}</error>`
      else if (result.verdict !== 'PASS') inner = `      <skipped type="${result.verdict}" message="${xml(result.reason)}"/>`
      const properties = `      <properties><property name="verdict" value="${result.verdict}"/><property name="csmsRequirement" value="${result.csmsRequirement}"/><property name="profiles" value="${xml(result.profiles.join('; '))}"/></properties>`
      return [head, properties, inner, '    </testcase>'].filter(Boolean).join('\n')
    })
    const count = (verdict: Verdict) => results.filter((result) => result.verdict === verdict).length
    return `  <testsuite name="OCPP ${summary.version} block ${block}" tests="${results.length}" failures="${count('FAIL')}" errors="${count('ERROR')}" skipped="${count('BLOCKED') + count('NOT_AUTOMATABLE') + count('NOT_IMPLEMENTED')}">\n${cases.join('\n')}\n  </testsuite>`
  })
  const c = summary.counts
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="OCPP ${summary.version} CSMS conformance" tests="${summary.results.length}" failures="${c.FAIL}" errors="${c.ERROR}" skipped="${c.BLOCKED + c.NOT_AUTOMATABLE + c.NOT_IMPLEMENTED}" timestamp="${summary.startedAt}">\n${suites.join('\n')}\n</testsuites>\n`
}

export function csvReport(summary: RunSummary): string {
  const header = ['version', 'csms_variant', 'tc', 'title', 'block', 'profiles', 'csms_requirement', 'verdict', 'step', 'reason', 'expected', 'received', 'notes', 'unsolicited_csms_calls', 'station', 'security_profile', 'duration_ms']
  const rows = summary.results.map((result) =>
    [
      result.version,
      summary.options.variant,
      result.id,
      result.title,
      result.block,
      result.profiles.join('; '),
      result.csmsRequirement,
      result.verdict,
      result.step ?? '',
      result.reason,
      json(result.expected),
      json(result.received),
      result.notes.join(' | '),
      [...new Set(result.unsolicited)].join(' '),
      result.stationId ?? '',
      result.securityProfile ?? '',
      result.durationMs,
    ]
      .map(csv)
      .join(','),
  )
  return [header.join(','), ...rows].join('\n') + '\n'
}

/** A PASS whose validated request carried OCPP content the harness wrote (runner note PASS-THROUGH). */
export function isPassThrough(result: CaseResult): boolean {
  return result.verdict === 'PASS' && result.notes.some((note) => note.startsWith('PASS-THROUGH:'))
}

/** FAIL and BLOCKED are both backend results (a deviation, a missing capability); ERROR is the harness's. */
function nonConformances(summary: RunSummary): string {
  const ids = (verdict: string) => summary.results.filter((result) => result.verdict === verdict).map((result) => result.id)
  const fail = ids('FAIL')
  const blocked = ids('BLOCKED')
  const list = (values: string[]) => (values.length ? ` (${values.join(', ')})` : '')
  return `Backend non-conformances: ${fail.length} FAIL${list(fail)} and ${blocked.length} BLOCKED, where the CSMS lacks the capability or refused it for the operator${list(blocked)}.`
}

export function markdown(summary: RunSummary): string {
  const c = summary.counts
  const executed = c.PASS + c.FAIL
  const passThrough = summary.results.filter(isPassThrough).length
  const built = c.PASS - passThrough
  const lines: string[] = [
    `# OCPP ${summary.version} CSMS conformance run`,
    '',
    `- Run: \`${summary.runId}\` (${summary.startedAt} to ${summary.finishedAt})`,
    `- CSMS under test: \`${summary.csms.backendDir}\``,
    ...Object.entries(summary.csms.instances).map(([name, instance]) => `- Instance ${name}: REST ${instance.apiUrl}, OCPP ${instance.wsUrl}`),
    `- Parallelism ${summary.options.parallel}, default security profile ${summary.options.securityProfile}`,
    summary.options.variant === 'default'
      ? '- CSMS configuration: shipped defaults (reference result)'
      : `- CSMS configuration: **variant ${summary.options.variant}** (instance sp2-legacy, ENABLE_LEGACY_PLATFORM_PAYMENTS=true). This is NOT the shipped configuration; results here do not describe the product as deployed.`,
    '',
    'This is the project\'s own harness executing the Part 6 scripts. It is not OCTT and a PASS here is not an OCA certification result.',
    '',
    '## Totals',
    '',
    '| Verdict | Cases |',
    '|---|---:|',
    `| PASS (message built by the CSMS) | ${built} |`,
    `| PASS-THROUGH (validations only show that the CSMS relayed a harness-written payload) | ${passThrough} |`,
    `| FAIL | ${c.FAIL} |`,
    `| BLOCKED | ${c.BLOCKED} |`,
    `| NOT_AUTOMATABLE | ${c.NOT_AUTOMATABLE} |`,
    `| ERROR (harness) | ${c.ERROR} |`,
    `| NOT_IMPLEMENTED (no script yet) | ${c.NOT_IMPLEMENTED} |`,
    `| **Total** | **${summary.results.length}** |`,
    '',
    executed > 0
      ? `Of the ${executed} cases that reached a PASS/FAIL verdict, ${built} passed on messages the CSMS built and ${passThrough} passed only as PASS-THROUGH.`
      : 'No case reached a PASS/FAIL verdict.',
    '',
    nonConformances(summary),
    '',
    `PASS-THROUGH cases (the validated request carried OCPP content written by the harness: generic protocol-control endpoint, or an operator field the CSMS relays verbatim; their validations show relaying, not generation, and they are not counted as PASS above): ${passThrough}. Each carries a PASS-THROUGH note.`,
    '',
    (() => {
      const warned = summary.results.filter((result) => result.verdict === 'PASS' && result.notes.some((note) => note.startsWith('WARNING')))
      return `PASS cases with a WARNING (allowed by the script, but the vendor should be warned): ${warned.length}${warned.length ? ` (${warned.map((result) => result.id).join(', ')})` : ''}. Each carries a WARNING note.`
    })(),
    '',
    `PASS cases that depend on an operator action the official script does not have: ${
      summary.results.filter((result) => result.verdict === 'PASS' && result.notes.some((note) => note.startsWith('EXTRA MANUAL ACTION'))).length
    }. Each carries an EXTRA MANUAL ACTION note.`,
    '',
    '## By block',
    '',
    '| Block | PASS | PASS-THROUGH | FAIL | BLOCKED | NOT_AUTOMATABLE | ERROR | NOT_IMPLEMENTED |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
  ]
  const blocks = [...new Set(summary.results.map((result) => result.block))].sort()
  for (const block of blocks) {
    const inBlock = summary.results.filter((result) => result.block === block)
    const n = (verdict: Verdict) => inBlock.filter((result) => result.verdict === verdict).length
    const relayed = inBlock.filter(isPassThrough).length
    lines.push(`| ${block} | ${n('PASS') - relayed} | ${relayed} | ${n('FAIL')} | ${n('BLOCKED')} | ${n('NOT_AUTOMATABLE')} | ${n('ERROR')} | ${n('NOT_IMPLEMENTED')} |`)
  }
  lines.push('', '## Cases', '', '| Case | Title | Req. | Verdict | Step | Reason |', '|---|---|:-:|---|---|---|')
  for (const result of summary.results) {
    if (result.verdict === 'NOT_IMPLEMENTED') continue
    lines.push(`| ${result.id} | ${result.title} | ${result.csmsRequirement} | ${isPassThrough(result) ? 'PASS-THROUGH' : result.verdict} | ${result.step ?? ''} | ${(result.reason || (result.verdict === 'PASS' ? (result.notes.find((note) => note.startsWith('WARNING')) ?? '') : '')).replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`)
  }
  const interesting = summary.results.filter((result) => ['FAIL', 'BLOCKED', 'ERROR', 'NOT_AUTOMATABLE'].includes(result.verdict))
  if (interesting.length) lines.push('', '## Details')
  for (const result of interesting) {
    lines.push('', `### ${result.id} — ${result.verdict}`, '', result.title, '', '```', detail(result), '```')
    if (result.exchange.length) lines.push('', 'Last messages:', '', '```', renderExchange(result, 14), '```')
  }
  const withNotes = summary.results.filter((result) => result.verdict === 'PASS' && (result.notes.length || result.unsolicited.length))
  if (withNotes.length) lines.push('', '## Remarks on passed cases', '')
  for (const result of withNotes) {
    for (const note of result.notes) lines.push(`- ${result.id}: ${note}`)
    if (result.unsolicited.length) lines.push(`- ${result.id}: CSMS sent requests the script does not contain: ${[...new Set(result.unsolicited)].join(', ')}`)
  }
  const missing = summary.results.filter((result) => result.verdict === 'NOT_IMPLEMENTED')
  if (missing.length) lines.push('', '## Cases without a script', '', missing.map((result) => result.id).join(', '))
  return lines.join('\n') + '\n'
}

export function writeReports(summary: RunSummary, outDir: string): { dir: string; files: string[] } {
  const dir = join(outDir, summary.runId)
  mkdirSync(join(dir, 'exchanges'), { recursive: true })
  const files: Array<[string, string]> = [
    ['junit.xml', junit(summary)],
    ['results.csv', csvReport(summary)],
    ['summary.md', markdown(summary)],
    ['results.json', JSON.stringify({ ...summary, results: summary.results.map(({ exchange: _exchange, ...rest }) => rest) }, null, 2)],
  ]
  for (const [name, content] of files) writeFileSync(join(dir, name), content)
  for (const result of summary.results) {
    if (result.exchange.length === 0) continue
    writeFileSync(join(dir, 'exchanges', `${result.id}.log`), `${result.id} ${result.title}\n${detail(result)}\n\n${renderExchange(result)}\n`)
    writeFileSync(join(dir, 'exchanges', `${result.id}.json`), JSON.stringify(result.exchange, null, 1))
  }
  // Stable copies of the most recent run, for CI artefacts and quick reading.
  for (const [name, content] of files) writeFileSync(join(outDir, `latest-${name}`), content)
  return { dir, files: files.map(([name]) => join(dir, name)) }
}

/**
 * Where a run's reports go unless `--out` says otherwise. 2.0.1 keeps `reports/` (and its
 * `latest-*` copies) as before; every other version has its own folder (`reports/ocpp16/`), so
 * runs of different versions never overwrite each other's `latest-*`. Variant runs go one level
 * further down (`variant-<name>/`), never next to the reference reports.
 */
export function defaultReportDir(reportsRoot: string, version: OcppVersion, variant: string): string {
  const base = version === '2.0.1' ? reportsRoot : join(reportsRoot, `ocpp${version.replace(/\./g, '')}`)
  return variant === 'default' ? base : join(base, `variant-${variant}`)
}
