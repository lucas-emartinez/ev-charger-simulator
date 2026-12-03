/**
 * Executes test cases against the CSMS: one freshly provisioned station per case, bounded
 * parallelism, one verdict per case with the evidence attached.
 */
import { randomBytes } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ReferenceCsms, type OperatorApi, type ProvisionedStation } from '../csms/referenceCsms.ts'
import { HARNESS_ROOT, loadRuntimeEnv, type CsmsVariant } from '../csms/runtime.ts'
import { TestContext, type AnyStation, type TestSystemConfig } from '../dsl/context.ts'
import { TestContext16, type TestSystemConfig16 } from '../dsl/context16.ts'
import { CASE_ID_16, type CaseDefinition16 } from '../dsl/define16.ts'
import { loadCertificateAndKey, makeLeaf, type CertificateAndKey } from '../pki/testPki.ts'
import type { CaseDefinition } from '../dsl/define.ts'
import { BlockedError, FailError, NotAutomatableError, type FailureDetail, type Verdict } from '../dsl/verdict.ts'
import { redact, redactText, safeUrl } from '../redact.ts'
import { ExchangeLog, type ExchangeEntry } from '../station/exchange.ts'
import { Station } from '../station/station.ts'
import { Station16 } from '../station/station16.ts'
import type { OcppVersion } from '../versions/index.ts'

export interface CatalogCase {
  id: string
  title: string
  /** 2.0.1: the functional block letter. 1.6: the section of chapter 3, two digits ("04"). */
  block: string
  blockName: string
  useCases: string[]
  certification: Array<{ profile: string; csms: 'M' | 'C' | null; featureGroup: string | null; condition: string }>
  inCertificationProgram: boolean
  source: { printedPages: number[] }
}

export interface CaseResult {
  id: string
  title: string
  block: string
  version: OcppVersion
  verdict: Verdict
  /** FAIL: the deviation. BLOCKED: missing capability. NOT_AUTOMATABLE: what is needed. ERROR: harness problem. */
  reason: string
  step?: number | string
  expected?: unknown
  received?: unknown
  /** Further deviations noticed during the case (schema-invalid unsolicited calls, ...). */
  additionalFailures: FailureDetail[]
  notes: string[]
  /** CSMS-initiated calls no step expected (answered with conformant defaults). */
  unsolicited: string[]
  stationId?: string
  chargerId?: string
  securityProfile?: number
  profiles: string[]
  csmsRequirement: 'M' | 'C' | '-'
  durationMs: number
  exchange: ExchangeEntry[]
}

export interface RunOptions {
  version: OcppVersion
  ids?: string[]
  blocks?: string[]
  profile?: string
  mandatoryOnly?: boolean
  /** Include catalog cases that have no script yet as NOT_IMPLEMENTED. */
  includeMissing: boolean
  parallel: number
  securityProfile: 1 | 2 | 3
  /** CSMS configuration under test. `default` is the shipped one and the only reference result. */
  variant: CsmsVariant
  caseTimeoutMs: number
  messageTimeoutMs: number
  onResult?: (result: CaseResult) => void
}

const VERSION_DIR: Record<OcppVersion, string> = { '1.6': '16', '2.0.1': '201', '2.1': '21' }

/** A case of any version: 2.0.1 (`defineCase`) or 1.6 (`defineCase16`). */
export type AnyCaseDefinition = CaseDefinition | CaseDefinition16

const CASE_FILE: Record<OcppVersion, RegExp> = {
  '1.6': /^(TC_\d{3}(?:_\d+)?_CSMS)\.ts$/,
  '2.0.1': /^(TC_[A-Z]_\d+_CSMS)\.ts$/,
  '2.1': /^(TC_[A-Z]_\d+_CSMS)\.ts$/,
}

/**
 * Directory / report group of a case: the block letter of a 2.x id, the catalog section of a 1.6
 * id ("??" when the id is not in the 1.6 catalog).
 */
export function blockOf(version: OcppVersion, id: string, catalogById: Map<string, CatalogCase>): string {
  if (version === '1.6') return catalogById.get(id)?.block ?? '??'
  return id[3]
}

/** Numeric parts of an id, for ordering (TC_004_1 before TC_004_2 before TC_010; B_2 before B_10). */
function idNumbers(id: string): number[] {
  return [...id.matchAll(/_(\d+)/g)].map((match) => Number(match[1]))
}

function compareIds(a: string, b: string): number {
  const x = idNumbers(a)
  const y = idNumbers(b)
  for (let index = 0; index < Math.max(x.length, y.length); index++) {
    const difference = (x[index] ?? -1) - (y[index] ?? -1)
    if (difference !== 0) return difference
  }
  return a.localeCompare(b)
}

export function loadCatalog(version: OcppVersion): CatalogCase[] {
  const file = join(HARNESS_ROOT, 'cases', VERSION_DIR[version], 'catalog.json')
  if (!existsSync(file)) return []
  return (JSON.parse(readFileSync(file, 'utf8')) as { cases: CatalogCase[] }).cases
}

/**
 * Finds case scripts: cases/<version>/<block>/<TC_ID>.ts, where <block> is the 2.0.1 block letter
 * or the 1.6 section ("04"). A 1.6 case must be in the 1.6 catalog and export a defineCase16.
 */
export async function loadCases(version: OcppVersion): Promise<Map<string, AnyCaseDefinition>> {
  const root = join(HARNESS_ROOT, 'cases', VERSION_DIR[version])
  const found = new Map<string, AnyCaseDefinition>()
  if (!existsSync(root)) return found
  const catalogById = new Map(loadCatalog(version).map((entry) => [entry.id, entry]))
  for (const block of readdirSync(root, { withFileTypes: true })) {
    if (!block.isDirectory()) continue
    for (const file of readdirSync(join(root, block.name))) {
      const match = CASE_FILE[version].exec(file)
      if (!match) continue
      const module = (await import(pathToFileURL(join(root, block.name, file)).href)) as { default?: AnyCaseDefinition }
      const definition = module.default
      if (!definition) throw new Error(`${file}: must default-export ${version === '1.6' ? 'defineCase16' : 'defineCase'}({...})`)
      if (definition.id !== match[1]) throw new Error(`${file}: exports id ${definition.id}`)
      if (version === '1.6' && (!CASE_ID_16.test(definition.id) || !definition.versions.includes('1.6'))) throw new Error(`${file}: an OCPP 1.6 case is written with defineCase16`)
      const expected = blockOf(version, match[1], catalogById)
      if (expected !== block.name) throw new Error(`${file}: belongs in directory ${expected}/, not ${block.name}/`)
      found.set(definition.id, definition)
    }
  }
  return found
}

export function selectIds(catalog: CatalogCase[], cases: Map<string, AnyCaseDefinition>, options: RunOptions): string[] {
  const known = new Map(catalog.map((entry) => [entry.id, entry]))
  const block = (id: string) => blockOf(options.version, id, known)
  let ids = options.includeMissing ? [...new Set([...known.keys(), ...cases.keys()])] : [...cases.keys()]
  if (options.ids?.length) {
    const wanted = options.ids.map((id) => (id.endsWith('_CSMS') ? id : `${id}_CSMS`))
    const unknown = wanted.filter((id) => !known.has(id) && !cases.has(id))
    if (unknown.length) throw new Error(`Unknown case id(s): ${unknown.join(', ')}`)
    ids = wanted
  }
  if (options.blocks?.length) ids = ids.filter((id) => options.blocks?.includes(block(id)))
  if (options.profile) {
    const wanted = options.profile.toLowerCase()
    ids = ids.filter((id) =>
      known.get(id)?.certification.some((c) => c.profile.toLowerCase() === wanted || c.featureGroup?.toLowerCase() === wanted),
    )
  }
  if (options.mandatoryOnly) ids = ids.filter((id) => known.get(id)?.certification.some((c) => c.csms === 'M'))
  return ids.sort((a, b) => block(a).localeCompare(block(b)) || compareIds(a, b))
}

function testSystemConfig(): TestSystemConfig {
  // Unique per case so that cases running in parallel can never affect each other's tokens.
  const token = (prefix: string) => `${prefix}${randomBytes(7).toString('hex').toUpperCase()}`
  return {
    vendorName: 'OCPP Harness',
    model: 'HX-1',
    evseId: 1,
    connectorId: 1,
    validIdToken: { idToken: token('A'), type: 'ISO14443' },
    validIdToken2: { idToken: token('B'), type: 'ISO14443' },
    invalidIdToken: { idToken: token('F'), type: 'ISO14443' },
    groupIdToken: { idToken: token('G'), type: 'Central' },
    masterPassGroupId: token('M'),
    transactionDurationMs: Number(process.env.HARNESS_TRANSACTION_DURATION_MS ?? 1000),
    meterValuesIntervalMs: Number(process.env.HARNESS_METER_INTERVAL_MS ?? 1000),
    energyPerIntervalWh: 250,
  }
}

function testSystemConfig16(): TestSystemConfig16 {
  // idTag is a CiString20 in 1.6: 15 characters, unique per case.
  const tag = (prefix: string) => `${prefix}${randomBytes(7).toString('hex').toUpperCase()}`
  return {
    vendorName: 'OCPP Harness',
    model: 'HX-16',
    connectorId: 1,
    validIdTag: tag('A'),
    validIdTag2: tag('B'),
    invalidIdTag: tag('F'),
    parentIdTag: tag('P'),
    transactionDurationMs: Number(process.env.HARNESS_TRANSACTION_DURATION_MS ?? 1000),
    meterValuesIntervalMs: Number(process.env.HARNESS_METER_INTERVAL_MS ?? 1000),
    energyPerIntervalWh: 250,
  }
}

/** What a version's setup hands to the shared case skeleton. */
interface PreparedCase {
  context: { notes: string[]; csms: OperatorApi; note(text: string): void }
  body: () => Promise<void>
}

/** Resources a setup acquires; the skeleton releases them whatever happens. */
interface CaseResources {
  stations: AnyStation[]
  releaseOperator?: () => void
  /** Filled as soon as the primary station is registered (for the report). */
  provisioned?: ProvisionedStation
  securityProfile: 1 | 2 | 3
}

function runtimeCas(csms: ReferenceCsms): { stationCa?: CertificateAndKey; v2gCa?: CertificateAndKey } {
  const runtimePki = csms.env.pki
  return {
    stationCa: runtimePki ? loadCertificateAndKey(runtimePki.stationCaCert, runtimePki.stationCaKey) : undefined,
    v2gCa: runtimePki ? loadCertificateAndKey(runtimePki.v2gCaCert, runtimePki.v2gCaKey) : undefined,
  }
}

/**
 * Cases that need the CSMS to sign certificates or to send firmware borrow one of the standing
 * pool operators: the deployment lists an issuer and the firmware source only for those.
 */
export function usesPoolOperator(definition: { pkiIssuer?: boolean; firmwareSource?: boolean }): boolean {
  return Boolean(definition.pkiIssuer || definition.firmwareSource)
}

/** OCPP 2.0.1: Station, TestContext, Part 6 reusable states. */
async function setup201(definition: CaseDefinition, csms: ReferenceCsms, options: RunOptions, log: ExchangeLog, resources: CaseResources): Promise<PreparedCase> {
  const { securityProfile } = resources
  const cfg = testSystemConfig()
  const { stationCa, v2gCa } = runtimeCas(csms)
  cfg.stationCa = stationCa
  cfg.v2gCa = v2gCa
  // One operator account per case: complete isolation on the CSMS side. Cases that need the
  // CSMS to sign certificates borrow a standing issuer-enabled operator instead.
  let operator
  if (usesPoolOperator(definition)) {
    const lease = await csms.borrowPkiOperator(securityProfile)
    operator = lease.operator
    resources.releaseOperator = lease.release
  } else {
    operator = await csms.createOperator(securityProfile, definition.id)
  }
  const create = async (overrides: Partial<CaseDefinition['station'] & object> = {}, label = definition.id) => {
    const registered = await csms.provisionStation({ operator, securityProfile, ocppVersion: options.version, label })
    const station = new Station({
      version: options.version,
      station: { id: registered.identity, vendorName: cfg.vendorName, model: cfg.model, ...definition.station, ...overrides },
      connection: { wsUrl: registered.wsUrl, securityProfile, password: registered.password, caCert: registered.caCert },
      log,
      timeoutMs: options.messageTimeoutMs,
    })
    resources.stations.push(station)
    const api = csms.operatorFor(registered, log)
    if (securityProfile === 3) {
      const client = await configureProfile3(api, registered.identity, cfg.vendorName, stationCa)
      station.connection.clientCert = client.pem
      station.connection.clientKey = client.key
      if (!cfg.clientCertificate) cfg.clientCertificate = client
    }
    return { station, registered, operator: api }
  }
  const primary = await create()
  resources.provisioned = primary.registered
  log.note(`station ${primary.registered.identity} (charger ${primary.registered.chargerId}) on CSMS instance ${primary.registered.instance.name}, security profile ${securityProfile}, operator ${operator.email}`)
  // "<Configured valid_idtoken>" must be known to the CSMS before the scenario starts.
  await primary.operator.registerIdToken(cfg.validIdToken, `harness ${definition.id}`)

  const t = new TestContext({
    caseId: definition.id,
    station: primary.station,
    csms: primary.operator,
    cfg,
    log,
    stationFactory: async (overrides) => {
      const extra = await create(overrides, `${definition.id} extra`)
      return { station: extra.station, csms: extra.operator }
    },
  })
  return {
    context: t,
    body: async () => {
      if (definition.before) {
        log.note(`── before: reusable state ${definition.before}`)
        await t.state.reach(definition.before)
        log.note('── main')
      }
      await definition.run(t)
    },
  }
}

/**
 * OCPP 1.6: Station16, TestContext16, the 1.6 reusable states. Provisioning, as an operator does
 * it in the product: onboarding with ocpp_version 1.6 (the CSMS issues a 40-hex AuthorizationKey,
 * presented as its 20 raw bytes), then the "<Configured Valid IdTag>" registered as one of the
 * operator's RFID cards. Connectors are not pre-declared: the CSMS creates each one from the
 * station's first StatusNotification (type "Unknown", needs_review), and only then accepts the
 * operator setup of its plug type and power (`t.csms.configureConnectors`; before that it answers
 * UNKNOWN_CONNECTOR). No OCPP 1.6 message carries the plug type.
 */
async function setup16(definition: CaseDefinition16, csms: ReferenceCsms, options: RunOptions, log: ExchangeLog, resources: CaseResources): Promise<PreparedCase> {
  const { securityProfile } = resources
  const cfg = testSystemConfig16()
  const { stationCa } = runtimeCas(csms)
  cfg.stationCa = stationCa
  let operator
  if (usesPoolOperator(definition)) {
    const lease = await csms.borrowPkiOperator(securityProfile)
    operator = lease.operator
    resources.releaseOperator = lease.release
  } else {
    operator = await csms.createOperator(securityProfile, definition.id)
  }
  const create = async (overrides: Partial<CaseDefinition16['station'] & object> = {}, label = definition.id) => {
    const registered = await csms.provisionStation({ operator, securityProfile, ocppVersion: '1.6', label })
    const layout = { id: registered.identity, vendorName: cfg.vendorName, model: cfg.model, ...definition.station, ...overrides }
    const station = new Station16({
      version: '1.6',
      station: layout,
      connection: { wsUrl: registered.wsUrl, securityProfile, password: registered.password, caCert: registered.caCert, authKeyHex: true },
      log,
      timeoutMs: options.messageTimeoutMs,
    })
    resources.stations.push(station)
    const api = csms.operatorFor(registered, log)
    if (securityProfile === 3) {
      const client = await configureProfile3(api, registered.identity, cfg.vendorName, stationCa)
      station.connection.clientCert = client.pem
      station.connection.clientKey = client.key
    }
    return { station, registered, operator: api }
  }
  const primary = await create()
  resources.provisioned = primary.registered
  log.note(
    `OCPP 1.6 station ${primary.registered.identity} (charger ${primary.registered.chargerId}) on CSMS instance ${primary.registered.instance.name}, security profile ${securityProfile}, operator ${operator.email}, ${primary.station.model.connectors.length} connector(s)`,
  )
  await primary.operator.registerIdToken({ idToken: cfg.validIdTag, type: 'ISO14443' }, `harness ${definition.id}`)

  const t = new TestContext16({
    caseId: definition.id,
    station: primary.station,
    csms: primary.operator,
    cfg,
    log,
    stationFactory: async (overrides) => {
      const extra = await create(overrides, `${definition.id} extra`)
      return { station: extra.station, csms: extra.operator }
    },
  })
  return {
    context: t,
    body: async () => {
      if (definition.before) {
        log.note(`── before: reusable state ${definition.before}`)
        await t.state.reach(definition.before)
        log.note('── main')
      }
      await definition.run(t)
    },
  }
}

function isCase16(definition: AnyCaseDefinition, version: OcppVersion): definition is CaseDefinition16 {
  return version === '1.6'
}

async function runOne(
  definition: AnyCaseDefinition,
  catalogEntry: CatalogCase | undefined,
  csms: ReferenceCsms,
  options: RunOptions,
): Promise<CaseResult> {
  const started = Date.now()
  const log = new ExchangeLog()
  const base: CaseResult = {
    id: definition.id,
    title: definition.title,
    block: catalogEntry?.block ?? blockOf(options.version, definition.id, new Map()),
    version: options.version,
    verdict: 'ERROR',
    reason: '',
    additionalFailures: [],
    notes: [],
    unsolicited: [],
    profiles: [...new Set(catalogEntry?.certification.map((c) => c.featureGroup ?? c.profile) ?? [])],
    csmsRequirement: catalogEntry?.certification.some((c) => c.csms === 'M') ? 'M' : catalogEntry?.certification.some((c) => c.csms === 'C') ? 'C' : '-',
    durationMs: 0,
    exchange: log.entries,
  }
  // Results end up in every report and on the console: redact them like the exchange log.
  const finish = (verdict: Verdict, reason: string, extra: Partial<CaseResult> = {}): CaseResult => {
    const result: CaseResult = { ...base, ...extra, verdict, reason, durationMs: Date.now() - started }
    return {
      ...result,
      reason: redactText(result.reason),
      expected: result.expected === undefined ? undefined : redact(result.expected),
      received: result.received === undefined ? undefined : redact(result.received),
      additionalFailures: redact(result.additionalFailures),
      notes: result.notes.map(redactText),
    }
  }

  if (definition.notAutomatable) return finish('NOT_AUTOMATABLE', definition.notAutomatable)

  const resources: CaseResources = { stations: [], securityProfile: definition.securityProfile ?? options.securityProfile }
  const { stations } = resources
  let context: PreparedCase['context'] | undefined
  try {
    const prepared = isCase16(definition, options.version)
      ? await setup16(definition, csms, options, log, resources)
      : await setup201(definition as CaseDefinition, csms, options, log, resources)
    context = prepared.context
    base.stationId = resources.provisioned?.identity
    base.chargerId = resources.provisioned?.chargerId
    base.securityProfile = resources.securityProfile

    const budget = definition.timeoutMs ?? options.caseTimeoutMs
    let timer: ReturnType<typeof setTimeout> | undefined
    const running = prepared.body()
    // If the budget expires the body keeps unwinding in the background; its late rejection is expected.
    running.catch(() => undefined)
    await Promise.race([
      running,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new FailError({ message: `Case exceeded its ${budget} ms budget`, step: log.currentStep })), budget)
      }),
    ]).finally(() => clearTimeout(timer))

    // Let station-initiated follow-ups of unsolicited CSMS calls finish, then look for
    // deviations that happened outside awaited steps.
    await Promise.race([Promise.all(stations.map((s) => s.settle())), new Promise((resolve) => setTimeout(resolve, 5000))])
    notePassthrough(context)
    const stray = stations.flatMap((s) => s.violations)
    const common = { notes: context.notes, unsolicited: stations.flatMap((s) => s.unsolicited.map((call) => call.action)) }
    if (stray.length > 0) {
      const [first, ...rest] = stray
      return finish('FAIL', first.message, { ...common, step: first.step, expected: first.expected, received: first.received, additionalFailures: rest })
    }
    return finish('PASS', '', common)
  } catch (error) {
    if (context) notePassthrough(context)
    base.stationId ??= resources.provisioned?.identity
    base.chargerId ??= resources.provisioned?.chargerId
    const common = {
      notes: context?.notes ?? [],
      unsolicited: stations.flatMap((s) => s.unsolicited.map((call) => call.action)),
      additionalFailures: stations.flatMap((s) => s.violations),
    }
    if (error instanceof FailError) {
      return finish('FAIL', error.detail.message, { ...common, step: error.detail.step, expected: error.detail.expected, received: error.detail.received })
    }
    if (error instanceof BlockedError) return finish('BLOCKED', `${error.capability}: ${error.message}`, { ...common, step: error.step })
    if (error instanceof NotAutomatableError) return finish('NOT_AUTOMATABLE', error.requirement, { ...common, step: error.step })
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    return finish('ERROR', message, { ...common, step: log.currentStep })
  } finally {
    for (const station of stations) station.dispose()
    resources.releaseOperator?.()
  }
}

function notePassthrough(context: PreparedCase['context']): void {
  const actions = [...context.csms.passthrough]
  if (actions.length === 0) return
  context.note(
    `PASS-THROUGH: ${actions.join(', ')} carried OCPP content written by the harness (generic protocol-control endpoint, or an operator field relayed verbatim); their request validations show that the CSMS relays the operator request, not that it builds it.`,
  )
}

/**
 * Configuration state of every security-profile-3 case ("The CSMS supports security profile
 * 3"), done the way an operator does it in the product: enroll the station identity, trust the
 * station CA, issue the station's client certificate and activate profile 3 with it.
 */
async function configureProfile3(api: OperatorApi, identity: string, organization: string, stationCa: CertificateAndKey | undefined): Promise<CertificateAndKey> {
  if (!stationCa) throw new Error('No test station CA in .runtime/env.json; restart the backend with: bun run backend:up')
  await api.enrollCertificateIdentity(identity, organization)
  await api.enrollTrustAnchor('ChargingStation', stationCa.pem)
  const client = makeLeaf(identity, stationCa, { organization, clientAuth: true })
  await api.activateProfile3(client.pem)
  return client
}

export interface RunSummary {
  runId: string
  version: OcppVersion
  startedAt: string
  finishedAt: string
  csms: { backendDir: string; instances: Record<string, { apiUrl: string; wsUrl: string }> }
  options: Omit<RunOptions, 'onResult'>
  results: CaseResult[]
  counts: Record<Verdict, number>
}

export async function run(options: RunOptions): Promise<RunSummary> {
  const startedAt = new Date().toISOString()
  const env = loadRuntimeEnv()
  const csms = new ReferenceCsms(env, options.variant)
  const catalog = loadCatalog(options.version)
  const cases = await loadCases(options.version)
  const catalogById = new Map(catalog.map((entry) => [entry.id, entry]))
  const ids = selectIds(catalog, cases, options)

  const results: CaseResult[] = new Array(ids.length)
  let cursor = 0
  const worker = async () => {
    for (;;) {
      const index = cursor++
      if (index >= ids.length) return
      const id = ids[index]
      const definition = cases.get(id)
      const entry = catalogById.get(id)
      let result: CaseResult
      if (!definition) {
        result = {
          id,
          title: entry?.title ?? '',
          block: blockOf(options.version, id, catalogById),
          version: options.version,
          verdict: 'NOT_IMPLEMENTED',
          reason: `No script at cases/${VERSION_DIR[options.version]}/${blockOf(options.version, id, catalogById)}/${id}.ts`,
          additionalFailures: [],
          notes: [],
          unsolicited: [],
          profiles: [...new Set(entry?.certification.map((c) => c.featureGroup ?? c.profile) ?? [])],
          csmsRequirement: entry?.certification.some((c) => c.csms === 'M') ? 'M' : entry?.certification.some((c) => c.csms === 'C') ? 'C' : '-',
          durationMs: 0,
          exchange: [],
        }
      } else if (!(definition.versions as OcppVersion[]).includes(options.version)) {
        continue
      } else {
        result = await runOne(definition, entry, csms, options)
      }
      results[index] = result
      options.onResult?.(result)
    }
  }
  const workers = Math.max(1, Math.min(options.parallel, ids.length))
  await Promise.all(Array.from({ length: workers }, worker))

  const done = results.filter((result) => result !== undefined)
  const counts: Record<Verdict, number> = { PASS: 0, FAIL: 0, BLOCKED: 0, NOT_AUTOMATABLE: 0, ERROR: 0, NOT_IMPLEMENTED: 0 }
  for (const result of done) counts[result.verdict]++
  const { onResult: _ignored, ...plainOptions } = options
  return {
    runId: startedAt.replace(/[:.]/g, '-'),
    version: options.version,
    startedAt,
    finishedAt: new Date().toISOString(),
    csms: {
      // Only the folder name: an absolute path would leak the local username into the reports.
      backendDir: basename(env.backendDir),
      instances: Object.fromEntries(Object.entries(env.instances).map(([name, instance]) => [name, { apiUrl: safeUrl(instance.apiUrl), wsUrl: safeUrl(instance.wsUrl) }])),
    },
    options: plainOptions,
    results: done,
    counts,
  }
}
