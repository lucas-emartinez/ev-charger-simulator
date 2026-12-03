/**
 * Conformance runner CLI.
 *
 *   node src/cli.ts run                       every implemented case
 *   node src/cli.ts run --all                 the whole catalog (cases without a script: NOT_IMPLEMENTED)
 *   node src/cli.ts run --block B,E           by functional block
 *   node src/cli.ts run --id TC_B_01_CSMS     by id (comma list; the _CSMS suffix is optional)
 *   node src/cli.ts run --profile Core        by Part 5 profile or feature group
 *   node src/cli.ts run --mandatory           only cases Mandatory for a CSMS
 *   node src/cli.ts list [--block B]          catalog with implementation status
 *   node src/cli.ts run --version 16          OCPP 1.6 cases (cases/16; --block is the section, e.g. 04)
 *
 * Options: --parallel N (default 4)  --version 2.0.1|201|1.6|16 (default 2.0.1)  --sp 1|2|3 (default 2)
 *          --timeout MS (per case, default 120000)  --message-timeout MS (default 15000)
 *          --out DIR (default reports/ for 2.0.1, reports/ocpp16/ for 1.6)  --verbose (print the exchange of non-passing cases)
 *          --variant default|legacy-auth  (legacy-auth = instance with ENABLE_LEGACY_PLATFORM_PAYMENTS=true;
 *                                          for script development only, never the reference result)
 *
 * Exit code: 0 when no case FAILed or ERRORed, 1 otherwise, 2 on usage or setup errors.
 */
import { join } from 'node:path'
import { HARNESS_ROOT, type CsmsVariant } from './csms/runtime.ts'
import { redactText } from './redact.ts'
import { ExchangeLog } from './station/exchange.ts'
import { defaultReportDir, writeReports } from './runner/report.ts'
import { loadCases, loadCatalog, run, type CaseResult, type RunOptions } from './runner/run.ts'
import { parseVersion, supportedVersions } from './versions/index.ts'

function parse(argv: string[]): { command: string; flags: Map<string, string> } {
  const [command = 'help', ...rest] = argv
  const flags = new Map<string, string>()
  for (let index = 0; index < rest.length; index++) {
    const argument = rest[index]
    if (!argument.startsWith('--')) throw new Error(`Unexpected argument ${argument}`)
    const [name, inline] = argument.slice(2).split('=', 2)
    if (inline !== undefined) flags.set(name, inline)
    else if (rest[index + 1] !== undefined && !rest[index + 1].startsWith('--')) flags.set(name, rest[++index])
    else flags.set(name, 'true')
  }
  return { command, flags }
}

const list = (value: string | undefined): string[] | undefined => value?.split(',').map((item) => item.trim()).filter(Boolean)

const SYMBOL: Record<string, string> = { PASS: 'PASS ', FAIL: 'FAIL ', BLOCKED: 'BLOCK', NOT_AUTOMATABLE: 'N/AUT', ERROR: 'ERROR', NOT_IMPLEMENTED: 'TODO ' }

async function main(): Promise<number> {
  const { command, flags } = parse(process.argv.slice(2))
  if (command === 'help' || flags.has('help')) {
    process.stdout.write('Usage: node src/cli.ts run|list [--all] [--block A,B] [--id TC_..] [--profile NAME] [--mandatory] [--parallel N] [--version 2.0.1|1.6] [--sp 1|2|3] [--timeout MS] [--message-timeout MS] [--out DIR] [--verbose]\n')
    return 0
  }
  const version = parseVersion(flags.get('version'))
  if (!supportedVersions().includes(version)) throw new Error(`OCPP ${version} has no adapter yet (available: ${supportedVersions().join(', ')})`)

  if (command === 'list') {
    const catalog = loadCatalog(version)
    const cases = await loadCases(version)
    const blocks = list(flags.get('block'))
    let implemented = 0
    for (const entry of catalog) {
      if (blocks && !blocks.includes(entry.block)) continue
      const has = cases.has(entry.id)
      if (has) implemented++
      const requirement = entry.certification.some((c) => c.csms === 'M') ? 'M' : entry.certification.some((c) => c.csms === 'C') ? 'C' : '-'
      process.stdout.write(`${has ? 'x' : ' '} ${entry.id.padEnd(13)} ${version === '1.6' ? `${entry.block} ` : ''}${requirement} ${entry.title}\n`)
    }
    process.stdout.write(`\n${implemented} of ${catalog.length} catalog cases have a script (OCPP ${version}).\n`)
    return 0
  }

  if (command !== 'run') throw new Error(`Unknown command ${command}`)
  const verbose = flags.has('verbose')
  const options: RunOptions = {
    version,
    ids: list(flags.get('id')),
    blocks: list(flags.get('block')),
    profile: flags.get('profile'),
    mandatoryOnly: flags.has('mandatory'),
    includeMissing: flags.has('all'),
    parallel: Number(flags.get('parallel') ?? 4),
    securityProfile: Number(flags.get('sp') ?? process.env.HARNESS_SECURITY_PROFILE ?? 2) as 1 | 2 | 3,
    variant: (flags.get('variant') ?? 'default') as CsmsVariant,
    caseTimeoutMs: Number(flags.get('timeout') ?? 120_000),
    messageTimeoutMs: Number(flags.get('message-timeout') ?? 15_000),
    onResult: (result: CaseResult) => {
      if (result.verdict === 'NOT_IMPLEMENTED' && !verbose) return
      const where = result.step !== undefined ? ` [step ${result.step}]` : ''
      process.stdout.write(`${SYMBOL[result.verdict]} ${result.id.padEnd(13)} ${(result.durationMs / 1000).toFixed(1).padStart(5)}s ${result.title}${result.reason ? `\n        ->${where} ${result.reason}` : ''}\n`)
      if (verbose && result.verdict !== 'PASS' && result.exchange.length) {
        const log = new ExchangeLog()
        log.entries.push(...result.exchange)
        process.stdout.write(log.render(40).split('\n').map((line) => `        ${line}`).join('\n') + '\n')
      }
    },
  }
  if (options.variant !== 'default' && options.variant !== 'legacy-auth') throw new Error(`Unknown --variant ${options.variant}`)
  if (options.variant !== 'default') {
    process.stdout.write(`NOTE: running against CSMS variant "${options.variant}", which is not the shipped configuration.\n`)
  }
  const summary = await run(options)
  // Variant runs go to their own folder so they can never overwrite the reference reports.
  const out = writeReports(summary, flags.get('out') ?? defaultReportDir(join(HARNESS_ROOT, 'reports'), version, options.variant))
  const c = summary.counts
  process.stdout.write(`\n${summary.results.length} cases: PASS ${c.PASS}  FAIL ${c.FAIL}  BLOCKED ${c.BLOCKED}  NOT_AUTOMATABLE ${c.NOT_AUTOMATABLE}  ERROR ${c.ERROR}  NOT_IMPLEMENTED ${c.NOT_IMPLEMENTED}\n`)
  process.stdout.write(`reports: ${out.dir}\n`)
  return c.FAIL + c.ERROR > 0 ? 1 : 0
}

// A case that outlives its budget may still reject after its verdict was recorded; never let
// that abort a long run.
process.on('unhandledRejection', (reason) => {
  process.stderr.write(`harness: late rejection ignored: ${redactText(reason instanceof Error ? reason.message : String(reason))}\n`)
})

try {
  process.exitCode = await main()
} catch (error) {
  process.stderr.write(`harness: ${redactText(error instanceof Error ? error.message : String(error))}\n`)
  process.exitCode = 2
}
