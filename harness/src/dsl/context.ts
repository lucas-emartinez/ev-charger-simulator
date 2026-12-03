/**
 * What a test case sees: the station it drives, the CSMS operator, the configured values of
 * the Test System, the reusable states of Part 6, and assertion helpers that produce FAIL
 * verdicts with expected/received evidence.
 *
 * Every FAIL is redacted where it is raised (reason, expected and received go through the
 * redaction module), so a secret cannot reach a result or a report even if a case forgets.
 * Secrets are compared with `secretEqual`, which reports only match / no match and the lengths.
 */
import { isDeepStrictEqual } from 'node:util'
import type { OperatorApi, QueuedCommand } from '../csms/referenceCsms.ts'
import type { ExchangeLog } from '../station/exchange.ts'
import type { CertificateAndKey } from '../pki/testPki.ts'
import type { IdToken } from '../station/model.ts'
import type { StationIdentity } from '../station/model.ts'
import type { ExpectCallOptions, ReceivedCall, Station, StationConfig, StationEngine } from '../station/station.ts'
import { mentionsSecret, redact, redactText } from '../redact.ts'
import { ReusableStates } from './states.ts'
import { BlockedError, FailError, NotAutomatableError } from './verdict.ts'

type Json = Record<string, unknown>

/** The "<Configured ...>" values of the official scripts. */
export interface TestSystemConfig {
  vendorName: string
  model: string
  evseId: number
  connectorId: number
  /** `<Configured valid_idtoken_idtoken>` / `_type`: registered at the CSMS before the case runs. */
  validIdToken: IdToken
  /** A second valid idToken (multi-EVSE scripts). NOT registered automatically: `t.csms.registerIdToken`. */
  validIdToken2: IdToken
  /** `<Configured invalid_idtoken_idtoken>`: never registered anywhere. */
  invalidIdToken: IdToken
  /** `<Configured groupIdToken>`: a value only; configuring it at the CSMS is up to the case. */
  groupIdToken: IdToken
  /** `<Configured masterpass_group_id>`: a value only. */
  masterPassGroupId: string
  /** Root that issues station certificates (the CSMS issuer and the sp3 client trust store). */
  stationCa?: CertificateAndKey
  /** Root that issues V2G (SECC) certificates. */
  v2gCa?: CertificateAndKey
  /** `<Configured client certificate>` of a security-profile-3 case (set by the runner). */
  clientCertificate?: CertificateAndKey
  /** `<Configured Transaction Duration>`, shortened: the scripts only need the ordering. */
  transactionDurationMs: number
  /** `<Configured sampled/clock-aligned Meter Values interval>`, shortened. */
  meterValuesIntervalMs: number
  /** Energy added to the register per metering interval, Wh. */
  energyPerIntervalWh: number
}

export interface CsmsCallOptions extends ExpectCallOptions {
  action: string
  /**
   * The "Manual Action" that makes the CSMS send the request. Omit when the CSMS sends it on
   * its own. The expectation is registered before the trigger runs.
   */
  trigger?: () => Promise<QueuedCommand | void>
}

export interface CsmsCallResult extends ReceivedCall {
  /** What the operator endpoint returned (CSMS-side messageId of the queued command). */
  command?: QueuedCommand
}

/** A station of any OCPP version (Station for 2.0.1, Station16 for 1.6). */
export type AnyStation = StationEngine<{ identity: StationIdentity }, any>

export interface CaseContextInit<S extends AnyStation, C, O> {
  caseId: string
  station: S
  csms: OperatorApi
  cfg: C
  log: ExchangeLog
  stationFactory: (overrides: Partial<O>) => Promise<{ station: S; csms: OperatorApi }>
}

/**
 * Version-agnostic part of the test context: steps, CSMS-initiated calls, verdict helpers and
 * assertions. `S` is the station class of the version, `C` its configured values, `O` its
 * station layout options.
 */
export class CaseContext<S extends AnyStation, C, O> {
  readonly caseId: string
  readonly station: S
  /** Operator of the CSMS for this case's station ("manual actions" and effect checks). */
  readonly csms: OperatorApi
  readonly cfg: C
  readonly log: ExchangeLog
  /** Remarks that go to the report next to the verdict (e.g. manual validations still pending). */
  readonly notes: string[] = []
  private readonly stationFactory: CaseContextInit<S, C, O>['stationFactory']
  private readonly extraStations: S[] = []
  /** Values compared with secretEqual: scrubbed from every later failure of the case. */
  private readonly secrets = new Set<string>()

  constructor(init: CaseContextInit<S, C, O>) {
    this.caseId = init.caseId
    this.station = init.station
    this.csms = init.csms
    this.cfg = init.cfg
    this.log = init.log
    this.stationFactory = init.stationFactory
  }

  /** Stations created with `newStation`, so the runner can dispose them. */
  get stations(): S[] {
    return [this.station, ...this.extraStations]
  }

  /** A second, independent station registered at the CSMS (multi-station scenarios). */
  async newStation(overrides: Partial<O> = {}): Promise<{ station: S; csms: OperatorApi }> {
    const created = await this.stationFactory(overrides)
    this.extraStations.push(created.station)
    return created
  }

  // ── Structure ─────────────────────────────────────────────────────────────

  /**
   * Runs one numbered step of the official script. `n` is the step number as printed in
   * Part 6 (use "3-4" for a request/response pair, "Booted.1" inside reusable states).
   */
  async step<T>(n: number | string, description: string, body: () => Promise<T>): Promise<T> {
    const previous = this.log.currentStep
    this.log.currentStep = n
    this.log.add({ direction: '-', kind: 'NOTE', note: `── step ${n}: ${description}` })
    try {
      return await body()
    } catch (error) {
      if (error instanceof FailError && error.detail.step === undefined) error.detail.step = n
      if (error instanceof BlockedError && error.step === undefined) (error as { step?: number | string }).step = n
      if (error instanceof NotAutomatableError && error.step === undefined) (error as { step?: number | string }).step = n
      throw error
    } finally {
      this.log.currentStep = previous
    }
  }

  /**
   * A step in which the CSMS sends a request to the station: registers the expectation,
   * performs the manual action (if any), validates the request and answers it.
   */
  async csmsCall(options: CsmsCallOptions): Promise<CsmsCallResult> {
    const { action, trigger, ...expect } = options
    const pending = this.station.expectCall(action, expect)
    // The expectation may reject while the trigger is still running; keep it from being unhandled.
    pending.catch(() => undefined)
    let command: QueuedCommand | void = undefined
    if (trigger) {
      try {
        command = await trigger()
      } catch (error) {
        this.station.cancelExpectation(action)
        const step = expect.step ?? this.log.currentStep
        if (error instanceof FailError && error.detail.step === undefined) error.detail.step = step
        if ((error instanceof BlockedError || error instanceof NotAutomatableError) && error.step === undefined) {
          ;(error as { step?: number | string }).step = step
        }
        throw error
      }
    }
    const call = await pending
    return { ...call, command: command ?? undefined }
  }

  /**
   * An operator action the official script does not have, which the product needs for the
   * scenario to go on (a product-specific step). It runs as step `n` and leaves an
   * EXTRA MANUAL ACTION note, so a PASS that depends on it is reported as such, not as a clean PASS.
   */
  async extraManualAction<T>(n: number | string, description: string, how: string, body: () => Promise<T>): Promise<T> {
    const value = await this.step(`${n} (extra manual action)`, description, body)
    this.note(`EXTRA MANUAL ACTION (step ${n}): ${description}, through ${how}. The official script has no such action; this PASS depends on it.`)
    return value
  }

  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  note(text: string): void {
    this.notes.push(text)
    this.log.note(text)
  }

  // ── Verdict helpers ───────────────────────────────────────────────────────

  fail(message: string, evidence: { expected?: unknown; received?: unknown } = {}): never {
    const detail: { step?: number | string; message: string; expected?: unknown; received?: unknown } = { step: this.log.currentStep, message: this.scrub(redactText(message)) }
    if ('expected' in evidence) detail.expected = this.scrub(redact(evidence.expected))
    if ('received' in evidence) detail.received = this.scrub(redact(evidence.received))
    throw new FailError(detail)
  }

  /** Replaces every value registered as a secret, at any depth. */
  private scrub<T>(value: T): T {
    if (this.secrets.size === 0) return value
    if (typeof value === 'string') {
      let text: string = value
      for (const secret of this.secrets) text = text.split(secret).join(`<secret len=${secret.length}>`)
      return text as T
    }
    if (Array.isArray(value)) return value.map((item) => this.scrub(item)) as T
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.scrub(item)])) as T
    }
    return value
  }

  /** The scenario cannot be driven because the CSMS lacks `capability`. */
  blocked(capability: string, message?: string): never {
    throw new BlockedError(capability, message, this.log.currentStep)
  }

  /** The step needs real PKI, an EV or hardware. */
  notAutomatable(requirement: string): never {
    throw new NotAutomatableError(requirement, this.log.currentStep)
  }

  /**
   * "Post scenario validations: Manually validate ..." Pass a check to automate it through the
   * CSMS API; without one the case still passes but the report carries the pending validation.
   */
  async manualValidation(description: string, check?: () => Promise<void>): Promise<void> {
    if (!check) {
      this.note(`MANUAL VALIDATION PENDING: ${description}`)
      return
    }
    await this.step('post', description, check)
  }

  // ── Assertions (tool validations) ─────────────────────────────────────────

  assert(condition: unknown, message: string, evidence: { expected?: unknown; received?: unknown } = {}): void {
    if (!condition) this.fail(message, evidence)
  }

  /**
   * Field must equal `expected` (deep equality). `field` names it as in the official script.
   * A field that names a credential (password, AuthorizationKey, token, ...) is compared as
   * with secretEqual.
   */
  equal(received: unknown, expected: unknown, field: string): void {
    if (mentionsSecret(field)) return this.secretEqual(received, expected, field)
    if (!isDeepStrictEqual(received, expected)) this.fail(`${field} must be ${JSON.stringify(expected)}`, { expected, received })
  }

  /**
   * A credential must equal `expected`. A failure says only that it does not match and gives
   * the lengths (`<secret len=N>`), never the values; both values are also scrubbed from every
   * later failure of the case.
   */
  secretEqual(received: unknown, expected: unknown, field: string): void {
    for (const value of [received, expected]) if (typeof value === 'string' && value.length > 0) this.secrets.add(value)
    if (isDeepStrictEqual(received, expected)) return
    this.fail(`${field} does not match the expected value (secret, not shown)`, { expected: describeSecret(expected), received: describeSecret(received) })
  }

  oneOf(received: unknown, allowed: readonly unknown[], field: string): void {
    if (mentionsSecret(field)) {
      for (const value of [received, ...allowed]) if (typeof value === 'string' && value.length > 0) this.secrets.add(value)
      if (!allowed.some((candidate) => isDeepStrictEqual(candidate, received))) {
        this.fail(`${field} does not match any of the ${allowed.length} expected values (secret, not shown)`, { expected: allowed.map(describeSecret), received: describeSecret(received) })
      }
      return
    }
    if (!allowed.some((candidate) => isDeepStrictEqual(candidate, received))) {
      this.fail(`${field} must be one of ${allowed.map((a) => JSON.stringify(a)).join(', ')}`, { expected: allowed, received })
    }
  }

  /** Field must be omitted. */
  absent(received: unknown, field: string): void {
    if (received !== undefined) this.fail(`${field} must be omitted`, { expected: 'omitted', received })
  }

  present(received: unknown, field: string): void {
    if (received === undefined || received === null) this.fail(`${field} must be present`, { expected: 'present', received: 'omitted' })
  }

  /** Reads a dotted path such as "idTokenInfo.status" or "getVariableData[0].variable.name". */
  get(object: unknown, path: string): unknown {
    let current: unknown = object
    for (const part of path.replace(/\[(\d+)\]/g, '.$1').split('.')) {
      if (current === undefined || current === null) return undefined
      current = (current as Json)[part]
    }
    return current
  }
}

/** What a failure may say about a secret: whether it is there and its length. */
function describeSecret(value: unknown): string {
  if (value === undefined || value === null) return 'omitted'
  if (typeof value === 'string') return `<secret len=${value.length}>`
  return `<secret ${Array.isArray(value) ? 'array' : typeof value}>`
}

/** Test context of an OCPP 2.0.1 case: the Part 6 reusable states on a 2.0.1 Station. */
export class TestContext extends CaseContext<Station, TestSystemConfig, StationConfig['station']> {
  readonly state: ReusableStates

  constructor(init: CaseContextInit<Station, TestSystemConfig, StationConfig['station']>) {
    super(init)
    this.state = new ReusableStates(this)
  }
}
