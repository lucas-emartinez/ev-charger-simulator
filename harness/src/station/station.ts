/**
 * Headless charging station: transport + OCPP-J RPC + strict schema validation + station
 * model + default conformant behaviour. No Electron, React or Zustand.
 *
 * `StationEngine` is the version-agnostic part (OCPP-J framing, one outstanding CALL, schema
 * validation in both directions, CSMS-call expectations, follow-ups). `Station` adds the OCPP
 * 2.0.1 model and messages; `Station16` (station16.ts) the OCPP 1.6 ones.
 *
 * Reuses the simulator's Node transport (`src/main/websocket/ocpp-client.ts`).
 */
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OcppClient, type OcppEvent } from '../../../src/main/websocket/ocpp-client.ts'
import { FailError, type FailureDetail } from '../dsl/verdict.ts'
import {
  CALL,
  CALLERROR,
  CALLRESULT,
  encodeCall,
  encodeError,
  encodeResult,
  FrameError,
  parseFrame,
  type CallFrame,
  type RpcErrorCode,
} from '../ocppj/frame.ts'
import { formatViolations, schemasFor, type SchemaRegistry, type SchemaViolation } from '../schema/validator.ts'
import { adapterFor, type OcppVersion, type ProtocolAdapter } from '../versions/index.ts'
import { safeUrl } from '../redact.ts'
import { ExchangeLog } from './exchange.ts'
import { applyScheduledAvailability, meterValue, type StationOps } from './handlers201.ts'
import {
  activeTransactionOn,
  createStationModel,
  findConnector,
  findEvse,
  type ChargingState,
  type ConnectorStatus,
  type IdToken,
  type StationIdentity,
  type StationModel,
  type StationOptions,
  type Transaction,
} from './model.ts'

type Json = Record<string, unknown>

/** The harness sent something it should not have, or was misused. Reported as ERROR, never as a CSMS failure. */
export class HarnessError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HarnessError'
  }
}

export interface StationConnection {
  /** Base URL, e.g. wss://localhost:18901. The identity is appended as the last path segment. */
  wsUrl: string
  securityProfile: 1 | 2 | 3
  /** BasicAuthPassword. */
  password?: string
  /** PEM of the CA that signed the CSMS certificate. */
  caCert?: string
  clientCert?: string
  clientKey?: string
  /**
   * OCPP 1.6 AuthorizationKey: `password` is the 40-character hex form and the Basic auth header
   * carries the 20 raw bytes (OCPP-J 1.6 §6.2.2, Security Whitepaper A00.FR.205).
   */
  authKeyHex?: boolean
}

export interface ConnectOverrides {
  /**
   * CSMS base URL for this attempt only (e.g. the ocppCsmsUrl of a NetworkConnectionProfile the
   * CSMS set); the identity is appended as usual. Defaults to `connection.wsUrl`.
   */
  url?: string
  /** Basic auth username; defaults to the station identity. */
  username?: string
  /** Basic auth password; `null` sends no Authorization header at all. */
  password?: string | null
  /** Identity used in the URL path; defaults to the station identity. */
  urlIdentity?: string
  securityProfile?: 1 | 2 | 3
  caCert?: string
  /** TLS client certificate / key for this attempt only (security profile 3; `null` = present none). */
  clientCert?: string | null
  clientKey?: string | null
}

export interface ConnectResult {
  ok: boolean
  /** HTTP status of a refused upgrade (401, 403, ...), when the server answered with one. */
  httpStatus?: number
  error?: string
  /**
   * Set when the endpoint itself refused the attempt: it answered the WebSocket upgrade with a 4xx
   * status, or ended the TLS handshake with an alert. Unset for a failure that never reached a
   * listener or produced no refusal (connection refused, reset, timeout, 5xx).
   */
  refusal?: { kind: 'websocket-upgrade' | 'tls-alert'; detail: string }
}

/** TLS alert as OpenSSL reports it ("... tlsv13 alert certificate required ... SSL alert number 116"). */
const TLS_ALERT = /(?:sslv3|tlsv1\d?) alert ([a-z ]+?)(?::|$)|SSL alert number (\d+)/i

/** The refusal of a failed attempt, if the endpoint refused it (see ConnectResult.refusal). */
export function connectRefusal(httpStatus: number | undefined, error: string | undefined): ConnectResult['refusal'] {
  if (httpStatus !== undefined && httpStatus >= 400 && httpStatus < 500) return { kind: 'websocket-upgrade', detail: `HTTP ${httpStatus}` }
  const alert = TLS_ALERT.exec(error ?? '')
  if (alert) return { kind: 'tls-alert', detail: alert[1] ? `TLS alert ${alert[1].trim()}` : `TLS alert number ${alert[2]}` }
  return undefined
}

export interface SendOptions {
  step?: number | string
  timeoutMs?: number
  /** Send even though the payload violates the schema (negative tests only). */
  allowInvalidRequest?: boolean
  /** Do not fail on a schema-invalid response (the caller inspects it). */
  skipResponseValidation?: boolean
}

export interface CallError {
  errorCode: string
  errorDescription: string
  errorDetails: Json
}

export interface ReceivedCall {
  action: string
  messageId: string
  payload: Json
  /** What the station answered. */
  response?: Json
  error?: { code: string; description: string }
}

export type Responder = Json | ((payload: Json, defaultResponse: () => Json) => Json)

export interface ExpectCallOptions {
  step?: number | string
  timeoutMs?: number
  /** Only calls for which this returns true satisfy the expectation; others get default handling. */
  match?: (payload: Json) => boolean
  /** Tool validations on the received request. Throw FailError (use the DSL asserts). */
  validate?: (payload: Json) => void
  /**
   * Response dictated by the script. Omitted = the engine's conformant default for the
   * current station state. A function receives the request and a thunk for the default.
   */
  respond?: Responder
  /** Answer with a CALLERROR instead of a CALLRESULT. */
  respondError?: { code: RpcErrorCode; description?: string }
  /** Never answer (timeout tests). */
  noResponse?: boolean
  /**
   * Also run the station-initiated messages the spec attaches to this request
   * (e.g. NotifyReport after GetBaseReport). Default false: scripted cases normally send
   * those messages as explicit numbered steps.
   */
  followUp?: boolean
  /** Send the scripted response even if it violates the schema (negative tests only). */
  allowInvalidResponse?: boolean
}

interface Expectation {
  action: string
  options: ExpectCallOptions
  resolve: (call: ReceivedCall) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

interface PendingCall {
  action: string
  resolve: (value: { result?: Json; error?: CallError }) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export interface StationConfig<O = StationOptions> {
  version: OcppVersion
  connection: StationConnection
  station: O
  log?: ExchangeLog
  /** Default timeout for CSMS responses and expected CSMS calls. */
  timeoutMs?: number
  /** Also send NotifyEvent(AvailabilityState) next to every StatusNotification. */
  notifyEventForStatus?: boolean
}

export interface TransactionEventInput {
  eventType: 'Started' | 'Updated' | 'Ended'
  triggerReason: string
  /** Defaults to the single ongoing transaction, or the one on `evseId`. */
  transactionId?: string
  evseId?: number
  connectorId?: number
  chargingState?: ChargingState
  idToken?: IdToken
  stoppedReason?: string
  remoteStartId?: number
  offline?: boolean
  meterValue?: Json[]
  reservationId?: number
  /** Extra top-level fields merged into the request as-is. */
  extra?: Json
  /** Extra transactionInfo fields merged as-is. */
  transactionInfo?: Json
}

const RPC_ERROR_FOR_KEYWORD: Record<string, RpcErrorCode> = {
  required: 'OccurrenceConstraintViolation',
  minItems: 'OccurrenceConstraintViolation',
  maxItems: 'OccurrenceConstraintViolation',
  type: 'TypeConstraintViolation',
  additionalProperties: 'FormatViolation',
}

/** What every version's handler returns; `followUp` receives the station that ran it. */
interface EngineOutcome {
  response: Json
  followUp?: (station: never) => Promise<void>
}

export abstract class StationEngine<M extends { identity: StationIdentity }, O = StationOptions> {
  readonly version: OcppVersion
  readonly adapter: ProtocolAdapter
  readonly schemas: SchemaRegistry
  readonly model: M
  readonly log: ExchangeLog
  readonly connection: StationConnection
  /** CSMS deviations noticed outside any awaited step (bad unsolicited calls, stray frames). */
  readonly violations: FailureDetail[] = []
  /** CSMS calls no step was waiting for; answered with the conformant default. */
  readonly unsolicited: ReceivedCall[] = []
  timeoutMs: number

  private client: OcppClient
  private connected = false
  private closeInfo: { code?: number; reason?: string } | undefined
  private closeWaiters: Array<() => void> = []
  private readonly pending = new Map<string, PendingCall>()
  private readonly expectations: Expectation[] = []
  private sendChain: Promise<unknown> = Promise.resolve()
  private readonly background = new Set<Promise<void>>()

  constructor(config: StationConfig<O>, model: M) {
    this.version = config.version
    this.adapter = adapterFor(config.version)
    this.schemas = schemasFor(config.version)
    this.model = model
    this.log = config.log ?? new ExchangeLog()
    this.connection = config.connection
    this.timeoutMs = config.timeoutMs ?? 15_000
    this.client = this.newClient()
  }

  get id(): string {
    return this.model.identity.id
  }

  get isConnected(): boolean {
    return this.connected
  }

  get lastClose(): { code?: number; reason?: string } | undefined {
    return this.closeInfo
  }

  now(): string {
    return new Date().toISOString()
  }

  // ── Connection ────────────────────────────────────────────────────────────

  private newClient(): OcppClient {
    const client = new OcppClient(this.id, (event) => this.onTransportEvent(client, event))
    client.setReconnectConfig({ enabled: false })
    return client
  }

  async connect(overrides: ConnectOverrides = {}): Promise<ConnectResult> {
    if (this.connected) throw new HarnessError('Station is already connected')
    this.client = this.newClient()
    this.closeInfo = undefined
    const profile = overrides.securityProfile ?? this.connection.securityProfile
    const password = overrides.password === null ? undefined : (overrides.password ?? this.connection.password)
    const username = overrides.username ?? this.id
    const urlIdentity = overrides.urlIdentity ?? this.id
    const url = (overrides.url ?? this.connection.wsUrl).replace(/\/+$/, '')
    this.log.add({
      station: this.id,
      direction: 'CS->CSMS',
      kind: 'CONNECT',
      note: `HTTP upgrade ${safeUrl(`${url}/${urlIdentity}`)} subprotocol=${this.adapter.subprotocol} securityProfile=${profile} ${
        profile === 3
          ? `basicAuth=none clientCertificate=${(overrides.clientCert === null ? undefined : (overrides.clientCert ?? this.connection.clientCert)) ? 'yes' : 'none'}`
          : `basicAuth=${password === undefined ? 'none' : `user "${username}"`}`
      }`,
    })
    const result = await this.client.connect({
      url,
      chargePointId: urlIdentity,
      username: password === undefined ? undefined : username,
      password,
      subprotocol: this.adapter.subprotocol,
      securityProfile: profile,
      tlsCaCert: overrides.caCert ?? this.connection.caCert,
      tlsClientCert: overrides.clientCert === null ? undefined : (overrides.clientCert ?? this.connection.clientCert),
      tlsClientKey: overrides.clientKey === null ? undefined : (overrides.clientKey ?? this.connection.clientKey),
      isAuthKeyHex: this.connection.authKeyHex ?? false,
    })
    if (result.success) {
      this.connected = true
      this.log.add({ station: this.id, direction: 'CSMS->CS', kind: 'CONNECT', note: 'HTTP 101 Switching Protocols' })
      return { ok: true }
    }
    const status = /Unexpected server response: (\d{3})/.exec(result.error ?? '')
    const httpStatus = status ? Number(status[1]) : undefined
    this.log.add({
      station: this.id,
      direction: 'CSMS->CS',
      kind: 'CLOSE',
      note: `upgrade refused: ${httpStatus ? `HTTP ${httpStatus}` : (result.error ?? 'unknown error')}`,
    })
    const refusal = connectRefusal(httpStatus, result.error)
    return { ok: false, httpStatus, error: result.error, ...(refusal ? { refusal } : {}) }
  }

  async disconnect(): Promise<void> {
    if (!this.connected) return
    this.connected = false
    this.client.disconnect()
    this.log.add({ station: this.id, direction: 'CS->CSMS', kind: 'CLOSE', note: 'station closed the connection' })
    this.failPending(new HarnessError('Station disconnected while a request was pending'))
    // Give the CSMS a moment to observe the close before a reconnect with the same identity.
    await new Promise((resolve) => setTimeout(resolve, 150))
  }

  /** Resolves when the CSMS closes the connection, or rejects after the timeout. */
  waitForClose(timeoutMs = this.timeoutMs): Promise<{ code?: number; reason?: string }> {
    if (!this.connected) return Promise.resolve(this.closeInfo ?? {})
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new FailError({ message: `CSMS did not close the connection within ${timeoutMs} ms` })), timeoutMs)
      this.closeWaiters.push(() => {
        clearTimeout(timer)
        resolve(this.closeInfo ?? {})
      })
    })
  }

  private onTransportEvent(client: OcppClient, event: OcppEvent): void {
    if (client !== this.client) return
    const data = event.data as { raw?: string; connected?: boolean; code?: number; reason?: string; error?: string }
    if (event.type === 'message' && typeof data.raw === 'string') {
      this.onRaw(data.raw)
    } else if (event.type === 'status' && data.connected === false && this.connected) {
      this.connected = false
      this.closeInfo = { code: data.code, reason: data.reason }
      this.log.add({ station: this.id, direction: 'CSMS->CS', kind: 'CLOSE', note: `connection closed by CSMS code=${data.code ?? ''} reason=${data.reason ?? ''}` })
      this.failPending(new FailError({ message: `Connection closed by the CSMS (code ${data.code ?? 'n/a'}) while a response was pending` }))
      for (const waiter of this.closeWaiters.splice(0)) waiter()
    }
  }

  private failPending(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
      this.pending.delete(id)
    }
  }

  // ── Outgoing CALLs ────────────────────────────────────────────────────────

  /** Sends a CALL and returns the validated CALLRESULT payload. A CALLERROR is a FAIL. */
  async send(action: string, payload: Json, options: SendOptions = {}): Promise<Json> {
    const outcome = await this.exchange(action, payload, options)
    if (outcome.error) {
      throw new FailError({
        step: options.step ?? this.log.currentStep,
        message: `CSMS answered ${action}Request with CALLERROR`,
        expected: `${action}Response (CALLRESULT)`,
        received: outcome.error,
      })
    }
    return outcome.result as Json
  }

  /** Sends a CALL that the script expects the CSMS to answer with a CALLERROR. */
  async sendExpectingError(action: string, payload: Json, options: SendOptions = {}): Promise<CallError> {
    const outcome = await this.exchange(action, payload, { allowInvalidRequest: true, ...options })
    if (!outcome.error) {
      throw new FailError({
        step: options.step ?? this.log.currentStep,
        message: `CSMS answered ${action} with a CALLRESULT where a CALLERROR was expected`,
        expected: 'CALLERROR',
        received: outcome.result,
      })
    }
    return outcome.error
  }

  /** Sends arbitrary text on the socket (malformed-frame tests). */
  sendRaw(text: string): void {
    if (!this.connected) throw new HarnessError('Cannot send: station is not connected')
    this.log.add({ station: this.id, direction: 'CS->CSMS', kind: 'INVALID', body: text, note: 'raw frame' })
    this.client.send(text)
  }

  private exchange(action: string, payload: Json, options: SendOptions): Promise<{ result?: Json; error?: CallError }> {
    const step = options.step ?? this.log.currentStep
    const run = async (): Promise<{ result?: Json; error?: CallError }> => {
      if (!this.connected) throw new HarnessError(`Cannot send ${action}: station is not connected`)
      const check = this.schemas.validate(action, 'Request', payload)
      if (!check.ok && !options.allowInvalidRequest) {
        throw new HarnessError(`Harness built an invalid ${action}Request: ${formatViolations(check.violations)}`)
      }
      const id = randomUUID()
      const outcome = await new Promise<{ result?: Json; error?: CallError }>((resolve, reject) => {
        const timeoutMs = options.timeoutMs ?? this.timeoutMs
        const timer = setTimeout(() => {
          this.pending.delete(id)
          reject(new FailError({ step, message: `CSMS did not answer ${action}Request within ${timeoutMs} ms`, expected: `${action}Response`, received: 'no response' }))
        }, timeoutMs)
        this.pending.set(id, { action, resolve, reject, timer })
        this.log.add({ station: this.id, direction: 'CS->CSMS', kind: 'CALL', action, messageId: id, body: payload, step })
        const sent = this.client.send(encodeCall(id, action, payload))
        if (!sent.success) {
          clearTimeout(timer)
          this.pending.delete(id)
          reject(new HarnessError(`Transport refused ${action}: ${sent.error}`))
        }
      })
      if (outcome.result && !options.skipResponseValidation) {
        const verdict = this.schemas.validate(action, 'Response', outcome.result)
        if (!verdict.ok) {
          throw new FailError({
            step,
            message: `${action}Response from the CSMS violates the OCPP ${this.version} JSON schema: ${formatViolations(verdict.violations)}`,
            expected: `schema-valid ${action}Response`,
            received: outcome.result,
          })
        }
      }
      return outcome
    }
    // OCPP-J: one outstanding CALL per sender (Part 4 §4.1.1). Serialise everything the station sends.
    const next = this.sendChain.then(run, run)
    this.sendChain = next.catch(() => undefined)
    return next
  }

  // ── Incoming frames ───────────────────────────────────────────────────────

  private onRaw(raw: string): void {
    let frame
    try {
      frame = parseFrame(raw)
    } catch (error) {
      const frameError = error as FrameError
      this.log.add({ station: this.id, direction: 'CSMS->CS', kind: 'INVALID', body: raw, note: frameError.message })
      this.violations.push({ message: `CSMS sent a malformed OCPP-J frame: ${frameError.message}`, received: raw })
      if (this.connected) this.client.send(encodeError(frameError.messageId, this.adapter.rpcErrorCode(frameError.code), frameError.message))
      return
    }
    if (frame.type === CALLRESULT || frame.type === CALLERROR) {
      const pending = this.pending.get(frame.id)
      const kind = frame.type === CALLRESULT ? 'CALLRESULT' : 'CALLERROR'
      const body = frame.type === CALLRESULT ? frame.payload : { errorCode: frame.errorCode, errorDescription: frame.errorDescription, errorDetails: frame.errorDetails }
      this.log.add({ station: this.id, direction: 'CSMS->CS', kind, action: pending?.action, messageId: frame.id, body })
      if (!pending) {
        this.violations.push({ message: `CSMS sent a ${kind} for an unknown or already answered messageId ${frame.id}`, received: body })
        return
      }
      clearTimeout(pending.timer)
      this.pending.delete(frame.id)
      if (frame.type === CALLRESULT) pending.resolve({ result: frame.payload })
      else pending.resolve({ error: { errorCode: frame.errorCode, errorDescription: frame.errorDescription, errorDetails: frame.errorDetails } })
      return
    }
    if (frame.type === CALL) this.onCall(frame)
  }

  private answer(call: CallFrame, response: Json, step?: number | string): void {
    this.log.add({ station: this.id, direction: 'CS->CSMS', kind: 'CALLRESULT', action: call.action, messageId: call.id, body: response, step })
    if (this.connected) this.client.send(encodeResult(call.id, response))
  }

  private answerError(call: CallFrame, code: RpcErrorCode, description: string, step?: number | string): void {
    const wire = this.adapter.rpcErrorCode(code)
    this.log.add({ station: this.id, direction: 'CS->CSMS', kind: 'CALLERROR', action: call.action, messageId: call.id, body: { errorCode: wire, errorDescription: description }, step })
    if (this.connected) this.client.send(encodeError(call.id, wire, description))
  }

  private takeExpectation(action: string, payload: Json): Expectation | undefined {
    const index = this.expectations.findIndex((e) => e.action === action && (!e.options.match || e.options.match(payload)))
    if (index < 0) return undefined
    const [expectation] = this.expectations.splice(index, 1)
    clearTimeout(expectation.timer)
    return expectation
  }

  private runFollowUp(outcome: EngineOutcome, action: string): void {
    if (!outcome.followUp) return
    const followUp = outcome.followUp as unknown as (station: this) => Promise<void>
    const task: Promise<void> = followUp(this)
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error)
        // A follow-up cut short by the case ending (socket closed) is not a CSMS deviation.
        if (error instanceof FailError) this.violations.push({ ...error.detail, message: `While sending the messages that follow ${action}: ${error.detail.message}` })
        else this.log.note(`follow-up of ${action} stopped: ${message}`, this.id)
      })
      .finally(() => this.background.delete(task))
    this.background.add(task)
  }

  private onCall(call: CallFrame): void {
    const { action, payload } = call
    // 1. Action unknown to this OCPP version, or not one a CSMS may send.
    if (!this.schemas.hasAction(action)) {
      this.log.add({ station: this.id, direction: 'CSMS->CS', kind: 'CALL', action, messageId: call.id, body: payload })
      this.violations.push({ message: `CSMS sent "${action}", which is not an OCPP ${this.version} action`, received: payload })
      this.answerError(call, 'NotImplemented', `Unknown action ${action}`)
      return
    }
    if (!this.adapter.csmsInitiated.includes(action)) {
      this.log.add({ station: this.id, direction: 'CSMS->CS', kind: 'CALL', action, messageId: call.id, body: payload })
      this.violations.push({ message: `CSMS sent "${action}", which only a Charging Station may initiate in OCPP ${this.version}`, received: payload })
      this.answerError(call, 'NotSupported', `${action} is not a CSMS-initiated action`)
      return
    }
    // 2. Strict schema validation of the request.
    const check = this.schemas.validate(action, 'Request', payload)
    const candidate = check.ok ? this.takeExpectation(action, payload) : this.takeExpectationIgnoringMatch(action)
    const step = candidate?.options.step ?? this.log.currentStep
    this.log.add({
      station: this.id,
      direction: 'CSMS->CS',
      kind: 'CALL',
      action,
      messageId: call.id,
      body: payload,
      step: candidate ? step : undefined,
      note: candidate ? undefined : 'unsolicited: no step was waiting for it',
    })
    if (!check.ok) {
      const detail: FailureDetail = {
        step: candidate ? step : undefined,
        message: `${action}Request from the CSMS violates the OCPP ${this.version} JSON schema: ${formatViolations(check.violations)}`,
        expected: `schema-valid ${action}Request`,
        received: payload,
      }
      this.answerError(call, rpcErrorFor(check.violations), formatViolations(check.violations).slice(0, 255), step)
      if (candidate) candidate.reject(new FailError(detail))
      else this.violations.push(detail)
      return
    }
    const handler = this.adapter.handlers[action] as unknown as (model: M, request: Json) => EngineOutcome
    let defaultOutcome: EngineOutcome | undefined
    const computeDefault = (): EngineOutcome => {
      defaultOutcome ??= handler(this.model, payload)
      return defaultOutcome
    }
    // 3. Unsolicited call: behave like a conformant station.
    if (!candidate) {
      const outcome = computeDefault()
      this.answer(call, outcome.response)
      this.unsolicited.push({ action, messageId: call.id, payload, response: outcome.response })
      this.runFollowUp(outcome, action)
      return
    }
    // 4. Scripted call.
    const options = candidate.options
    let validationError: Error | undefined
    try {
      options.validate?.(payload)
    } catch (error) {
      validationError = error instanceof FailError ? new FailError({ ...error.detail, step }) : (error as Error)
    }
    const received: ReceivedCall = { action, messageId: call.id, payload }
    try {
      if (options.noResponse) {
        this.log.note(`${action}: deliberately not answered`, this.id)
      } else if (options.respondError) {
        this.answerError(call, options.respondError.code, options.respondError.description ?? '', step)
        received.error = { code: options.respondError.code, description: options.respondError.description ?? '' }
      } else {
        const response =
          options.respond === undefined
            ? computeDefault().response
            : typeof options.respond === 'function'
              ? options.respond(payload, () => computeDefault().response)
              : options.respond
        const responseCheck = this.schemas.validate(action, 'Response', response)
        if (!responseCheck.ok && !options.allowInvalidResponse) {
          this.answerError(call, 'InternalError', 'harness built an invalid response', step)
          throw new HarnessError(`Case scripted an invalid ${action}Response: ${formatViolations(responseCheck.violations)}`)
        }
        this.answer(call, response, step)
        received.response = response
        if (options.followUp && defaultOutcome) this.runFollowUp(defaultOutcome, action)
        else if (options.followUp) this.runFollowUp(computeDefault(), action)
      }
    } catch (error) {
      candidate.reject(error as Error)
      return
    }
    if (validationError) candidate.reject(validationError)
    else candidate.resolve(received)
  }

  private takeExpectationIgnoringMatch(action: string): Expectation | undefined {
    const index = this.expectations.findIndex((e) => e.action === action)
    if (index < 0) return undefined
    const [expectation] = this.expectations.splice(index, 1)
    clearTimeout(expectation.timer)
    return expectation
  }

  /**
   * Registers interest in the next CSMS-initiated `action`. MUST be called before whatever
   * makes the CSMS send it (use `t.csmsCall` in cases, which orders this correctly).
   */
  expectCall(action: string, options: ExpectCallOptions = {}): Promise<ReceivedCall> {
    if (!this.adapter.csmsInitiated.includes(action)) {
      throw new HarnessError(`${action} is not a CSMS-initiated action in OCPP ${this.version}`)
    }
    const step = options.step ?? this.log.currentStep
    const promise = new Promise<ReceivedCall>((resolve, reject) => {
      const timeoutMs = options.timeoutMs ?? this.timeoutMs
      const expectation: Expectation = {
        action,
        options: { ...options, step },
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = this.expectations.indexOf(expectation)
          if (index >= 0) this.expectations.splice(index, 1)
          reject(new FailError({ step, message: `CSMS did not send ${action}Request within ${timeoutMs} ms`, expected: `${action}Request`, received: 'nothing' }))
        }, timeoutMs),
      }
      this.expectations.push(expectation)
    })
    // The caller usually awaits later (after triggering the CSMS); never let an early rejection go unhandled.
    promise.catch(() => undefined)
    return promise
  }

  /** Drops a pending expectation without failing (its trigger could not be performed). */
  cancelExpectation(action: string): void {
    const index = this.expectations.findIndex((e) => e.action === action)
    if (index < 0) return
    const [expectation] = this.expectations.splice(index, 1)
    clearTimeout(expectation.timer)
    expectation.reject(new HarnessError(`Expectation for ${action} cancelled`))
  }

  /**
   * The first CSMS request `action` that no step was waiting for (answered by the default
   * handlers), whether it already arrived or arrives within `timeoutMs`; undefined otherwise.
   * Lets a case wait for something the CSMS sends on its own (e.g. after a boot) instead of
   * sleeping a fixed time and hoping it is over.
   */
  async waitForUnsolicited(action: string, timeoutMs: number): Promise<ReceivedCall | undefined> {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      const hit = this.unsolicited.find((call) => call.action === action)
      if (hit) return hit
      if (Date.now() >= deadline) return undefined
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }

  /** Asserts that the CSMS does NOT send `action` during the window. */
  async expectNoCall(action: string, windowMs: number, step?: number | string): Promise<void> {
    const before = this.unsolicited.length
    await new Promise((resolve) => setTimeout(resolve, windowMs))
    const hit = this.unsolicited.slice(before).find((call) => call.action === action)
    if (hit) throw new FailError({ step: step ?? this.log.currentStep, message: `CSMS sent ${action}Request although it must not`, expected: `no ${action}Request`, received: hit.payload })
  }

  /** Waits for station-initiated follow-up traffic to finish. Called by the runner at case end. */
  async settle(): Promise<void> {
    await Promise.allSettled([...this.background])
  }

  dispose(): void {
    for (const expectation of this.expectations.splice(0)) {
      clearTimeout(expectation.timer)
      expectation.reject(new HarnessError('Case ended while still expecting a CSMS call'))
    }
    this.failPending(new HarnessError('Case ended'))
    if (this.connected) {
      this.connected = false
      this.client.disconnect()
    }
  }

  /** PEM CSR (EC P-256) with CN = `commonName` and O = the station's vendor name. */
  createCsr(commonName: string): string {
    const dir = mkdtempSync(join(tmpdir(), 'harness-csr-'))
    try {
      execFileSync(
        'openssl',
        ['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-subj',
          `/CN=${commonName}/O=${this.model.identity.vendorName}`, '-keyout', join(dir, 'station.key'), '-out', join(dir, 'station.csr')],
        { stdio: 'ignore' },
      )
      return readFileSync(join(dir, 'station.csr'), 'utf8')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

/** OCPP 2.0.1 charging station: EVSEs, device model, TransactionEvent. */
export class Station extends StationEngine<StationModel> implements StationOps {
  notifyEventForStatus: boolean
  private nextEventId = 1

  constructor(config: StationConfig) {
    super(config, createStationModel(config.station))
    this.notifyEventForStatus = config.notifyEventForStatus ?? false
  }

  async reboot(reason = 'PowerUp'): Promise<void> {
    await this.disconnect()
    for (const transaction of this.model.transactions.values()) transaction.ended = true
    for (const evse of this.model.evses) evse.transactionId = undefined
    const result = await this.connect()
    if (!result.ok) throw new FailError({ message: `Reconnect after reset was refused: ${result.error}` })
    await this.boot(reason)
    await this.notifyAllConnectors()
  }

  // ── Station behaviours (message builders bound to the model) ──────────────

  async boot(reason = 'PowerUp', options: SendOptions = {}): Promise<Json> {
    const identity = this.model.identity
    const response = await this.send(
      'BootNotification',
      {
        reason,
        chargingStation: {
          model: identity.model,
          vendorName: identity.vendorName,
          serialNumber: identity.serialNumber,
          firmwareVersion: identity.firmwareVersion,
        },
      },
      options,
    )
    this.model.bootAccepted = response.status === 'Accepted'
    if (typeof response.interval === 'number' && response.interval > 0) this.model.heartbeatIntervalS = response.interval
    return response
  }

  async notifyConnectorStatus(evseId: number, connectorId: number, status: ConnectorStatus, options: SendOptions = {}): Promise<void> {
    const connector = findConnector(this.model, evseId, connectorId)
    if (!connector) throw new HarnessError(`No connector ${connectorId} on EVSE ${evseId}`)
    connector.status = status
    await this.send('StatusNotification', { timestamp: this.now(), connectorStatus: status, evseId, connectorId }, options)
    if (this.notifyEventForStatus) {
      await this.send(
        'NotifyEvent',
        {
          generatedAt: this.now(),
          seqNo: 0,
          tbc: false,
          eventData: [
            {
              eventId: this.nextEventId++,
              timestamp: this.now(),
              trigger: 'Delta',
              actualValue: status,
              eventNotificationType: 'HardWiredNotification',
              component: { name: 'Connector', evse: { id: evseId, connectorId } },
              variable: { name: 'AvailabilityState' },
            },
          ],
        },
        options,
      )
    }
  }

  /** Reports the current state of every connector (boot sequence, B01.FR.05). */
  async notifyAllConnectors(options: SendOptions = {}): Promise<void> {
    for (const evse of this.model.evses) {
      for (const connector of evse.connectors) {
        const status: ConnectorStatus =
          connector.status === 'Occupied' || connector.status === 'Faulted' || connector.status === 'Reserved'
            ? connector.status
            : this.model.operative && evse.operative && connector.operative
              ? 'Available'
              : 'Unavailable'
        await this.notifyConnectorStatus(evse.id, connector.id, status, options)
      }
    }
  }

  authorize(idToken: IdToken, options: SendOptions = {}): Promise<Json> {
    return this.send('Authorize', { idToken }, options)
  }

  heartbeat(options: SendOptions = {}): Promise<Json> {
    return this.send('Heartbeat', {}, options)
  }

  /** Adds energy to the EVSE register (what a real meter would have counted). */
  addEnergy(evseId: number, wattHours: number): void {
    this.model.meterWh.set(evseId, (this.model.meterWh.get(evseId) ?? 0) + wattHours)
  }

  sampledMeterValue(evseId: number, context: string): Json {
    return meterValue(this.model, evseId, context, this.now())
  }

  ongoingTransaction(evseId?: number): Transaction | undefined {
    if (evseId !== undefined) return activeTransactionOn(this.model, evseId)
    return [...this.model.transactions.values()].find((transaction) => !transaction.ended)
  }

  /**
   * Sends a TransactionEventRequest, managing transactionId, seqNo and the model.
   * `Started` creates the transaction; `Ended` closes it.
   */
  async transactionEvent(input: TransactionEventInput, options: SendOptions = {}): Promise<Json> {
    let transaction: Transaction | undefined
    if (input.eventType === 'Started') {
      const evseId = input.evseId ?? 1
      const evse = findEvse(this.model, evseId)
      if (!evse) throw new HarnessError(`No EVSE ${evseId}`)
      if (evse.transactionId) throw new HarnessError(`EVSE ${evseId} already has transaction ${evse.transactionId}`)
      transaction = {
        id: input.transactionId ?? randomUUID(),
        evseId,
        connectorId: input.connectorId ?? 1,
        seqNo: 0,
        chargingState: input.chargingState ?? 'Idle',
        started: true,
        ended: false,
        meterStartWh: this.model.meterWh.get(evseId) ?? 0,
        meterWh: this.model.meterWh.get(evseId) ?? 0,
        startedAt: this.now(),
      }
      this.model.transactions.set(transaction.id, transaction)
      evse.transactionId = transaction.id
      this.model.nextTransactionNumber++
    } else {
      transaction = input.transactionId ? this.model.transactions.get(input.transactionId) : this.ongoingTransaction(input.evseId)
      if (!transaction) throw new HarnessError(`No ongoing transaction to send TransactionEvent(${input.eventType}) for`)
    }
    if (input.chargingState) transaction.chargingState = input.chargingState
    if (input.idToken) transaction.idToken = input.idToken
    if (input.remoteStartId !== undefined) transaction.remoteStartId = input.remoteStartId
    const includeEvse = input.eventType === 'Started' || input.evseId !== undefined
    const payload: Json = {
      eventType: input.eventType,
      timestamp: this.now(),
      triggerReason: input.triggerReason,
      seqNo: transaction.seqNo++,
      ...(input.offline ? { offline: true } : {}),
      ...(input.reservationId !== undefined ? { reservationId: input.reservationId } : {}),
      transactionInfo: {
        transactionId: transaction.id,
        ...(input.chargingState ? { chargingState: input.chargingState } : {}),
        ...(input.stoppedReason ? { stoppedReason: input.stoppedReason } : {}),
        ...(input.remoteStartId !== undefined ? { remoteStartId: input.remoteStartId } : {}),
        ...(input.transactionInfo ?? {}),
      },
      ...(input.idToken ? { idToken: input.idToken } : {}),
      ...(includeEvse ? { evse: { id: input.evseId ?? transaction.evseId, connectorId: input.connectorId ?? transaction.connectorId } } : {}),
      ...(input.meterValue ? { meterValue: input.meterValue } : {}),
      ...(input.extra ?? {}),
    }
    if (input.eventType === 'Ended') {
      transaction.ended = true
      const evse = findEvse(this.model, transaction.evseId)
      if (evse?.transactionId === transaction.id) evse.transactionId = undefined
      applyScheduledAvailability(this.model)
    }
    return this.send('TransactionEvent', payload, options)
  }
}

function rpcErrorFor(violations: SchemaViolation[]): RpcErrorCode {
  return RPC_ERROR_FOR_KEYWORD[violations[0]?.keyword ?? ''] ?? 'PropertyConstraintViolation'
}
