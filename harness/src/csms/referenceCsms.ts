/**
 * Adapter for the reference CSMS: everything the harness does on the CSMS side goes through the
 * product's real REST API, authenticated as an operator (role charger_owner).
 *
 * "Manual Action" steps of the official scripts ("Request the CSMS to ...") map to
 * `OperatorApi`. When the product has no way to perform an action, the adapter throws
 * BlockedError naming the missing capability; it never fakes the action through the database.
 *
 * Isolation: every case gets its own operator account and its own station. The CSMS ties
 * RFID tokens, local lists, smart-charging groups and the "concurrent transaction" check to
 * the owning user, so sharing an operator between cases would let one case change another's
 * verdict.
 *
 * SQL is used in exactly two places, both test-environment plumbing with no REST equivalent:
 * marking an operator's e-mail as verified (the product mails a code; the test CSMS has no
 * mailbox) and assigning security profile 1 to a station on the plain-WebSocket instance
 * (onboarding always assigns profile 2).
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { BlockedError, FailError } from '../dsl/verdict.ts'
import type { ExchangeLog } from '../station/exchange.ts'
import { runPsql } from './psql.ts'
import type { IdToken } from '../station/model.ts'
import { instanceFor, ocspResponderUrl, type CsmsInstance, type CsmsVariant, type RuntimeEnv, type SecurityProfile } from './runtime.ts'

type Json = Record<string, unknown>

export interface ProvisionedStation {
  /** CSMS-side UUID of the charger (REST path parameter). */
  chargerId: string
  /** ChargingStationIdentity. */
  identity: string
  /** BasicAuthPassword. */
  password: string
  wsUrl: string
  caCert?: string
  securityProfile: SecurityProfile
  ocppVersion: string
  instance: CsmsInstance
  operator: Operator
}

/** A CSMS user with role charger_owner, created for one case. */
export interface Operator {
  instance: CsmsInstance
  email: string
  userId: string
  /** Bearer token for the REST API. */
  token: string
}

export interface RestResponse {
  status: number
  ok: boolean
  body: unknown
}

export interface QueuedCommand {
  /** OCPP messageId of the CALL the CSMS queued. */
  messageId: string
  raw: Json
}

export class ReferenceCsms {
  readonly env: RuntimeEnv
  readonly variant: CsmsVariant
  private forwarded = 0

  constructor(env: RuntimeEnv, variant: CsmsVariant = 'default') {
    this.env = env
    this.variant = variant
  }

  instance(profile: SecurityProfile): CsmsInstance {
    return instanceFor(this.env, profile, this.variant)
  }

  // ── Operators ─────────────────────────────────────────────────────────────

  /**
   * The auth endpoints have a 60 requests/minute budget per client address. The test CSMS is
   * started with 127.0.0.1 as a trusted proxy, so each operator registration presents its own
   * forwarded client address, as it would behind the product's reverse proxy.
   */
  private forwardedFor(): string {
    const n = (this.forwarded = (this.forwarded + 1) % 16_000_000)
    return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${(n & 255) || 1}`
  }

  /** Registers and logs in a brand-new operator (role charger_owner) through the public API. */
  async createOperator(profile: SecurityProfile, label: string): Promise<Operator> {
    const instance = this.instance(profile)
    const email = `tc-${randomBytes(9).toString('hex')}@harness.csms.test`
    const password = `Hx-${randomBytes(15).toString('hex')}`
    const headers = { 'content-type': 'application/json', 'x-forwarded-for': this.forwardedFor() }
    const post = (path: string, body: unknown) =>
      fetch(`${instance.apiUrl}${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) })
    const register = await post('/api/v1/auth/register', {
      email,
      password,
      first_name: 'Harness',
      last_name: label.slice(0, 90),
      role: 'charger_owner',
    })
    if (!register.ok) throw new Error(`Operator registration failed on ${instance.name}: HTTP ${register.status} ${await register.text()}`)
    this.sql(instance, `UPDATE users SET email_verified=true WHERE email='${email}'`)
    const login = await post('/api/v1/auth/login', { email, password })
    if (!login.ok) throw new Error(`Operator login failed on ${instance.name}: HTTP ${login.status} ${await login.text()}`)
    const body = (await login.json()) as { access_token: string; user: { id: string } }
    return { instance, email, userId: body.user.id, token: body.access_token }
  }

  private readonly leased = new Set<string>()
  private readonly leaseWaiters: Array<() => void> = []

  /**
   * Borrows, exclusively until `release`, one of the standing operators the instance was
   * started with a certificate issuer for (OCPP_PKI_CONFIG_PATH). Their earlier stations and
   * tokens remain; every case still gets its own new station and its own idToken.
   */
  async borrowPkiOperator(profile: SecurityProfile): Promise<{ operator: Operator; release: () => void }> {
    const instance = this.instance(profile)
    const pool = instance.pkiOwners ?? []
    if (pool.length === 0) {
      throw new Error(`CSMS instance ${instance.name} has no certificate-issuer operators (HARNESS_PKI_POOL); restart it with: bun run backend:up`)
    }
    let owner = pool.find((candidate) => !this.leased.has(`${instance.name}/${candidate.email}`))
    while (!owner) {
      await new Promise<void>((resolve) => this.leaseWaiters.push(resolve))
      owner = pool.find((candidate) => !this.leased.has(`${instance.name}/${candidate.email}`))
    }
    const key = `${instance.name}/${owner.email}`
    this.leased.add(key)
    const release = () => {
      if (this.leased.delete(key)) this.leaseWaiters.shift()?.()
    }
    try {
      const login = await fetch(`${instance.apiUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': this.forwardedFor() },
        body: JSON.stringify({ email: owner.email, password: owner.password }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!login.ok) throw new Error(`PKI pool operator login failed on ${instance.name}: HTTP ${login.status} ${await login.text()}`)
      const body = (await login.json()) as { access_token: string; user: { id: string } }
      return { operator: { instance, email: owner.email, userId: body.user.id, token: body.access_token }, release }
    } catch (error) {
      release()
      throw error
    }
  }

  /** Authenticated REST call. Retries on HTTP 429 (60 s fixed window). */
  async rest(operator: Operator, method: string, path: string, body?: unknown, log?: ExchangeLog): Promise<RestResponse> {
    const { instance, token } = operator
    for (let attempt = 0; ; attempt++) {
      log?.add({ direction: 'OPERATOR->CSMS', kind: 'REST', action: `${method} ${path}`, body })
      const response = await fetch(`${instance.apiUrl}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(30_000),
      })
      const text = await response.text()
      let parsed: unknown = text
      try {
        parsed = text ? JSON.parse(text) : null
      } catch {
        /* keep text */
      }
      log?.add({ direction: 'CSMS->OPERATOR', kind: 'REST', action: `${method} ${path}`, body: parsed, note: `HTTP ${response.status}` })
      if (response.status === 429 && attempt < 4) {
        await new Promise((resolve) => setTimeout(resolve, 15_000))
        continue
      }
      return { status: response.status, ok: response.ok, body: parsed }
    }
  }

  // ── Provisioning ──────────────────────────────────────────────────────────

  /** Registers a brand-new station through the product's onboarding endpoint. */
  async provisionStation(options: { operator: Operator; securityProfile: SecurityProfile; ocppVersion: string; label: string }): Promise<ProvisionedStation> {
    const { operator } = options
    const instance = operator.instance
    // Not logged: the response carries the station's BasicAuthPassword.
    const response = await this.rest(operator, 'POST', '/api/v1/chargers/onboarding/start', {
      ocpp_version: options.ocppVersion,
      name: `Harness ${options.label}`.slice(0, 250),
      address: 'Av. Conformance 201',
      city: 'Buenos Aires',
      country: 'AR',
      latitude: -34.6037,
      longitude: -58.3816,
      is_public: false,
    })
    if (!response.ok) throw new Error(`Station onboarding failed: HTTP ${response.status} ${JSON.stringify(response.body)}`)
    const body = response.body as { charger_id: string; ocpp_id: string; authorization_key: string }
    if (options.securityProfile === 1) {
      this.sql(instance, `UPDATE chargers SET security_profile=1 WHERE id='${body.charger_id.replace(/[^0-9a-f-]/gi, '')}'`)
    }
    return {
      chargerId: body.charger_id,
      identity: body.ocpp_id,
      password: body.authorization_key,
      wsUrl: instance.wsUrl,
      caCert: instance.caCertPath ? readFileSync(instance.caCertPath, 'utf8') : undefined,
      securityProfile: options.securityProfile,
      ocppVersion: options.ocppVersion,
      instance,
      operator,
    }
  }

  /** Test-environment plumbing only. Never use it to fake a CSMS behaviour. */
  sql(instance: CsmsInstance, statement: string): string {
    return runPsql(instance.databaseUrl, statement)
  }

  operatorFor(station: ProvisionedStation, log: ExchangeLog): OperatorApi {
    return new OperatorApi(this, station, log)
  }
}

/**
 * Operator actions on one station. Every method corresponds to something a human operator
 * could ask the CSMS to do; the OCPP message itself is always sent by the CSMS.
 */
export class OperatorApi {
  private readonly csms: ReferenceCsms
  readonly station: ProvisionedStation
  private readonly log: ExchangeLog

  constructor(csms: ReferenceCsms, station: ProvisionedStation, log: ExchangeLog) {
    this.csms = csms
    this.station = station
    this.log = log
  }

  /**
   * The same operator and station on the other process of this station's deployment (same
   * database and Redis; `sp2-upgrade` for `sp2`, whose listener also trusts station client
   * certificates): its operator API and its OCPP base URL.
   */
  deploymentPeer(): { operator: OperatorApi; wsUrl: string } {
    const own = this.station.instance
    const peer = Object.values(this.csms.env.instances).find((candidate) => candidate?.sharesDeploymentWith === own.name)
    if (!peer) throw new Error(`No second process of the ${own.name} deployment is running; start it with: bun run backend:up`)
    const station: ProvisionedStation = { ...this.station, instance: peer, wsUrl: peer.wsUrl, operator: { ...this.station.operator, instance: peer } }
    return { operator: new OperatorApi(this.csms, station, this.log), wsUrl: peer.wsUrl }
  }

  /** Raw authenticated REST call as this station's operator. */
  rest(method: string, path: string, body?: unknown): Promise<RestResponse> {
    return this.csms.rest(this.station.operator, method, path, body, this.log)
  }

  private async command(body: Json, capability: string): Promise<QueuedCommand> {
    const response = await this.rest('POST', `/api/v1/ocpp/${this.station.chargerId}/command`, body)
    const payload = (response.body ?? {}) as Json
    if (response.ok) return { messageId: String(payload.message_id ?? ''), raw: payload }
    const code = String(payload.code ?? (payload.error as Json | undefined)?.code ?? '')
    // A 422 is the product's JSON extractor refusing the body. Only "unknown variant" (no such
    // command) or "unknown field" (no such option) mean the capability is missing; any other 422
    // (wrong type, failed validation) is the CSMS refusing a legitimate operator request.
    const missingCommand = response.status === 422 && /unknown (?:variant|field)/.test(typeof response.body === 'string' ? response.body : JSON.stringify(payload))
    if (response.status === 404 || response.status === 405 || code === 'UNSUPPORTED_PROTOCOL_ACTION' || missingCommand) {
      throw new BlockedError(
        capability,
        `The CSMS has no operator endpoint for "${capability}" (POST /ocpp/{id}/command answered HTTP ${response.status} ${code || JSON.stringify(payload)})`,
      )
    }
    throw new FailError({
      message: `The CSMS refused the operator request "${capability}": HTTP ${response.status} ${JSON.stringify(payload)}`,
      expected: 'HTTP 202 and the corresponding OCPP request sent to the station',
      received: payload,
    })
  }

  /**
   * Asks the CSMS to send an arbitrary CSMS-initiated OCPP action with the given payload
   * (generic protocol-control endpoint). Throws BlockedError when the product does not allow
   * that action to be triggered by an operator.
   */
  sendAction(action: string, payload: Json): Promise<QueuedCommand> {
    this.passthrough.add(action)
    return this.command({ command: 'protocol', action, payload }, `operator-triggered ${action}`)
  }

  /**
   * OCPP content the harness writes and the CSMS only relays: actions sent through the generic
   * protocol-control endpoint, and operator fields that carry an OCPP structure verbatim (the
   * chargingProfile of a remote start). For those, the tool validations of the request show that
   * the CSMS relays the operator's request unchanged, not that it builds it. The runner reports
   * them next to the verdict.
   */
  readonly passthrough = new Set<string>()

  // Dedicated operator commands ────────────────────────────────────────────

  /** OCPP 2.x: OnIdle / Immediate (optionally one EVSE). OCPP 1.6: Hard / Soft (whole Charge Point). */
  reset(type: 'OnIdle' | 'Immediate' | 'Hard' | 'Soft', evseId?: number): Promise<QueuedCommand> {
    return this.command({ command: 'reset', type, ...(evseId !== undefined ? { evse_id: evseId } : {}) }, 'Reset')
  }

  /** `connectorNumber` is the CSMS-local connector number; 0 addresses the whole station. */
  changeAvailability(type: 'Operative' | 'Inoperative', connectorNumber = 0): Promise<QueuedCommand> {
    return this.command({ command: 'change_availability', connector_id: connectorNumber, type }, 'ChangeAvailability')
  }

  /** OCPP 2.x: the whole EVSE `evseId` (the request carries evse.id and no connectorId). */
  changeAvailabilityEvse(type: 'Operative' | 'Inoperative', evseId: number): Promise<QueuedCommand> {
    return this.command({ command: 'change_availability', evse_id: evseId, type }, 'ChangeAvailability (EVSE)')
  }

  clearCache(): Promise<QueuedCommand> {
    return this.command({ command: 'clear_cache' }, 'ClearCache')
  }

  unlockConnector(connectorNumber: number): Promise<QueuedCommand> {
    return this.command({ command: 'unlock_connector', connector_id: connectorNumber }, 'UnlockConnector')
  }

  triggerMessage(requestedMessage: string, connectorNumber?: number): Promise<QueuedCommand> {
    return this.command(
      { command: 'trigger_message', requested_message: requestedMessage, ...(connectorNumber !== undefined ? { connector_id: connectorNumber } : {}) },
      `TriggerMessage(${requestedMessage})`,
    )
  }

  getBaseReport(reportBase: 'ConfigurationInventory' | 'FullInventory' | 'SummaryInventory'): Promise<QueuedCommand> {
    return this.command({ command: 'get_base_report', report_base: reportBase }, 'GetBaseReport')
  }

  /**
   * `connectorNumber` 0 reserves any EVSE of the station. `connectorType` (OCPP 2.x) reserves a
   * connector type instead of an EVSE (H01 S3; use connectorNumber 0).
   */
  reserveNow(connectorNumber: number, idTag: string, expiryDate: string, parentIdTag?: string, connectorType?: string): Promise<QueuedCommand> {
    return this.command(
      {
        command: 'reserve_now',
        connector_id: connectorNumber,
        expiry_date: expiryDate,
        id_tag: idTag,
        ...(parentIdTag ? { parent_id_tag: parentIdTag } : {}),
        ...(connectorType ? { connector_type: connectorType } : {}),
      },
      'ReserveNow',
    )
  }

  cancelReservation(reservationId: number): Promise<QueuedCommand> {
    return this.command({ command: 'cancel_reservation', reservation_id: reservationId }, 'CancelReservation')
  }

  setVariable(component: string, variable: string, value: string): Promise<QueuedCommand> {
    return this.command({ command: 'change_configuration', key: variable, value, component }, 'SetVariables')
  }

  /** OCPP 1.6 ChangeConfiguration.req (key, value) through `command: change_configuration`, no 2.x component. */
  changeConfiguration(key: string, value: string): Promise<QueuedCommand> {
    return this.command({ command: 'change_configuration', key, value }, 'ChangeConfiguration')
  }

  /**
   * OCPP 1.6 GetConfiguration.req: every key (no `key` field) or the given keys, through the
   * product's `get_configuration` operator command (optional `keys`; the CSMS builds the request
   * and keeps the answer's configurationKey and unknownKey in the command record). BLOCKED when
   * the product has no such command.
   */
  getConfiguration(keys?: string[]): Promise<QueuedCommand> {
    return this.command({ command: 'get_configuration', ...(keys ? { keys } : {}) }, 'GetConfiguration')
  }

  getVariables(variables: Array<{ component: string; variable: string; attributeType?: string; instance?: string; evse?: { id: number; connectorId?: number } }>): Promise<QueuedCommand> {
    return this.sendAction('GetVariables', {
      getVariableData: variables.map((item) => ({
        component: { name: item.component, ...(item.evse ? { evse: item.evse } : {}) },
        variable: { name: item.variable, ...(item.instance ? { instance: item.instance } : {}) },
        ...(item.attributeType ? { attributeType: item.attributeType } : {}),
      })),
    })
  }

  setVariables(variables: Array<{ component: string; variable: string; value: string; attributeType?: string; instance?: string }>): Promise<QueuedCommand> {
    return this.sendAction('SetVariables', {
      setVariableData: variables.map((item) => ({
        component: { name: item.component },
        variable: { name: item.variable, ...(item.instance ? { instance: item.instance } : {}) },
        attributeValue: item.value,
        ...(item.attributeType ? { attributeType: item.attributeType } : {}),
      })),
    })
  }

  /**
   * Operator-initiated remote start (F01/F02, K05) with `command: request_start_transaction`.
   * The product only accepts one of the operator's own registered RFID cards as idToken (the
   * session is billed to that card); the CSMS builds the request, including idToken.type and
   * remoteStartId. `idToken.type` is not sent: the CSMS takes it from the stored card.
   */
  requestStartTransaction(request: { idToken: IdToken; evseId?: number; remoteStartId?: number; chargingProfile?: Json }): Promise<QueuedCommand> {
    return this.command(
      {
        command: 'request_start_transaction',
        id_token: request.idToken.idToken,
        ...(request.evseId !== undefined ? { evse_id: request.evseId } : {}),
        ...(request.remoteStartId !== undefined ? { remote_start_id: request.remoteStartId } : {}),
        ...(request.chargingProfile ? { charging_profile: request.chargingProfile } : {}),
      },
      'RequestStartTransaction',
    )
  }

  /**
   * OCPP 1.6 operator remote start (RemoteStartTransaction) with `command: request_start_transaction`:
   * `connectorId` is the CSMS-local connector number (omitted = the station chooses). The product
   * only accepts one of the operator's own registered RFID cards as idTag (OWNER_RFID_REQUIRED).
   */
  remoteStartTransaction(request: { idTag: string; connectorId?: number; chargingProfile?: Json }): Promise<QueuedCommand> {
    // The operator writes the whole OCPP chargingProfile; the CSMS relays it (PASS-THROUGH).
    if (request.chargingProfile) this.passthrough.add('RemoteStartTransaction.chargingProfile')
    return this.command(
      {
        command: 'request_start_transaction',
        id_token: request.idTag,
        ...(request.connectorId !== undefined ? { connector_id: request.connectorId } : {}),
        ...(request.chargingProfile ? { charging_profile: request.chargingProfile } : {}),
      },
      'RemoteStartTransaction',
    )
  }

  /** RequestStopTransaction (2.x) / RemoteStopTransaction (1.6: the integer transactionId as text). */
  requestStopTransaction(transactionId: string): Promise<QueuedCommand> {
    return this.command({ command: 'request_stop_transaction', transaction_id: transactionId }, 'RequestStopTransaction')
  }

  /** OCPP 1.6 GetDiagnostics.req through `command: get_diagnostics` (upload `location`). */
  getDiagnostics(location: string): Promise<QueuedCommand> {
    return this.command({ command: 'get_diagnostics', location }, 'GetDiagnostics')
  }

  /**
   * Local Authorization List endpoints (`/api/v1/local-auth/{id}/...`). They wait for the
   * station's answer and report it in the HTTP outcome (a NotSupported or Failed answer is a
   * 4xx/5xx), so they return the raw response; only a missing endpoint is BLOCKED.
   */
  private async localAuth(method: string, path: string, body: unknown, capability: string): Promise<RestResponse> {
    const response = await this.rest(method, `/api/v1/local-auth/${this.station.chargerId}${path}`, body)
    if (response.status === 404 || response.status === 405) {
      throw new BlockedError(capability, `${method} /local-auth/{id}${path} answered HTTP ${response.status} ${JSON.stringify(response.body)}`)
    }
    return response
  }

  /** GetLocalListVersion.req: GET /local-auth/{id}/version. */
  localListVersion(): Promise<RestResponse> {
    return this.localAuth('GET', '/version', undefined, 'GetLocalListVersion')
  }

  /** SendLocalList.req updateType Full with the given entries: POST /local-auth/{id}/list. */
  sendLocalListFull(entries: Array<{ idTag: string; status?: string }>): Promise<RestResponse> {
    return this.localAuth('POST', '/list', { entries: entries.map((entry) => ({ id_token: entry.idTag, status: entry.status ?? 'Accepted' })) }, 'SendLocalList (Full)')
  }

  /** SendLocalList.req updateType Differential adding `idTag`: POST /local-auth/{id}/add. */
  addLocalListEntry(idTag: string): Promise<RestResponse> {
    return this.localAuth('POST', '/add', { id_token: idTag }, 'SendLocalList (Differential)')
  }

  /** GetLogRequest (N01) through `command: get_log`; the CSMS chooses the requestId. */
  getLog(logType: 'DiagnosticsLog' | 'SecurityLog', location = 'https://logs.harness.csms.test/upload'): Promise<QueuedCommand> {
    return this.command({ command: 'get_log', log_type: logType, location }, `GetLog (${logType})`)
  }

  /** SetNetworkProfileRequest (B09, A05) through `command: set_network_profile`. */
  setNetworkProfile(configurationSlot: number, connectionData: Json): Promise<QueuedCommand> {
    return this.command({ command: 'set_network_profile', configuration_slot: configurationSlot, connection_data: connectionData }, 'SetNetworkProfile')
  }

  /**
   * SetVariables(SecurityCtrlr.BasicAuthPassword) (A01) through `command: set_basic_auth_password`.
   * The CSMS keeps the current password until the station accepts the new one. Without
   * `password` the CSMS generates it (OCPP 1.6: ChangeConfiguration.req AuthorizationKey).
   */
  setBasicAuthPassword(password?: string): Promise<QueuedCommand> {
    return this.command({ command: 'set_basic_auth_password', ...(password !== undefined ? { password } : {}) }, 'SetVariables(SecurityCtrlr.BasicAuthPassword)')
  }

  /** PublishFirmwareRequest (L03) through `command: publish_firmware`. */
  publishFirmware(location: string, checksum: string, requestId?: number): Promise<QueuedCommand> {
    return this.command(
      { command: 'publish_firmware', location, checksum, ...(requestId !== undefined ? { request_id: requestId } : {}) },
      'PublishFirmware',
    )
  }

  /** UnpublishFirmwareRequest (L04) through `command: unpublish_firmware`. */
  unpublishFirmware(checksum: string): Promise<QueuedCommand> {
    return this.command({ command: 'unpublish_firmware', checksum }, 'UnpublishFirmware')
  }

  /**
   * How the CSMS answers this station's BootNotification (B02, B03): the station's registration
   * status, an owner setting (PUT /api/v1/ocpp/{id}/registration). `Pending`: the CSMS reads the
   * device model (GetBaseReport), then accepts the station and asks for a new boot with
   * TriggerMessage. `Rejected`: the owner disabled the station; the CSMS answers Rejected,
   * refuses every other message with SecurityError and initiates nothing.
   */
  async configureBootResponse(status: 'Pending' | 'Rejected' | 'Accepted'): Promise<Json> {
    const response = await this.rest('PUT', `/api/v1/ocpp/${this.station.chargerId}/registration`, { status: status.toLowerCase() })
    if (response.status === 404 || response.status === 405) {
      throw new BlockedError(`BootNotification ${status}`, `PUT /ocpp/{id}/registration answered HTTP ${response.status}`)
    }
    if (!response.ok) {
      throw new FailError({
        message: `The CSMS refused the registration status ${status}: HTTP ${response.status} ${JSON.stringify(response.body)}`,
        expected: 'HTTP 200',
        received: response.body,
      })
    }
    return (response.body ?? {}) as Json
  }

  // Security (A, M) ─────────────────────────────────────────────────────────

  private securityPath(suffix = ''): string {
    return `/api/v1/protocol-security/${this.station.chargerId}${suffix}`
  }

  private async securityConfiguration(suffix: string, body: Json, what: string): Promise<Json> {
    const response = await this.rest('POST', this.securityPath(suffix), body)
    if (response.status === 404 || response.status === 405) {
      throw new BlockedError(what, `POST /protocol-security/{id}${suffix} answered HTTP ${response.status}`)
    }
    if (!response.ok) {
      throw new FailError({
        message: `The CSMS refused the operator configuration "${what}": HTTP ${response.status} ${JSON.stringify(response.body)}`,
        expected: 'HTTP 2xx',
        received: response.body,
      })
    }
    return (response.body ?? {}) as Json
  }

  /**
   * Enrolls the station's certificate identity (the commonName/serial and organization its
   * certificates must carry). The CSMS disconnects the station afterwards.
   */
  enrollCertificateIdentity(serial: string, organization: string): Promise<Json> {
    return this.securityConfiguration('/enroll', { serial, organization }, 'station certificate enrollment')
  }

  /** Enrolls a V2G (SECC) identity for V2G certificate signing. */
  enrollV2gIdentity(seccId: string, isoVersion = 'ISO15118-2'): Promise<Json> {
    return this.securityConfiguration('/v2g-identities', { secc_id: seccId, iso_version: isoVersion }, 'V2G identity enrollment')
  }

  /**
   * The Test System OCSP service URL the deployment allow-lists for this station's operator
   * (OCPP_OCSP_CONFIG_PATH, only for the PKI pool operators: declare `pkiIssuer: true`), the
   * path the runner's responder serves it on, and the responder port.
   */
  ocspResponder(): { url: string; path: string; port: number } {
    const base = this.csms.env.ocsp?.baseUrl
    const pool = this.station.instance.pkiOwners ?? []
    if (!base) throw new BlockedError('OCSP responder allow-list', 'The test CSMS was started without OCPP_OCSP_CONFIG_PATH; restart it with scripts/backend.ts')
    if (!pool.some((owner) => owner.userId === this.station.operator.userId)) {
      throw new Error('ocspResponder() needs a PKI pool operator (the only ones the deployment allow-lists): declare pkiIssuer: true')
    }
    const url = ocspResponderUrl(base, this.station.operator.userId)
    const parsed = new URL(url)
    return { url, path: parsed.pathname, port: Number(parsed.port) }
  }

  /**
   * Whether the deployment trusts the station's local eMAID binding for this station's operator
   * (`trust_station_contract_binding` in OCPP_OCSP_CONFIG_PATH, read at startup; off by default in
   * the product). The launcher opts every PKI pool operator in; no OCPP script has this step.
   */
  stationContractBinding(): boolean {
    const pool = this.station.instance.pkiOwners ?? []
    return this.csms.env.ocsp?.stationContractBinding === true && pool.some((owner) => owner.userId === this.station.operator.userId)
  }

  /**
   * Tells the CSMS to trust `certificatePem` for `purpose` (ChargingStation, Manufacturer, V2G).
   * Enrolling the same anchor twice is not an error.
   */
  async enrollTrustAnchor(purpose: 'ChargingStation' | 'Manufacturer' | 'V2G', certificatePem: string): Promise<void> {
    const response = await this.rest('POST', this.securityPath('/trust-anchors'), { purpose, certificate_pem: certificatePem })
    if (response.ok || response.status === 409) return
    if (response.status === 404 || response.status === 405) throw new BlockedError('trust anchor enrollment', `HTTP ${response.status}`)
    throw new FailError({
      message: `The CSMS refused to enroll a ${purpose} trust anchor: HTTP ${response.status} ${JSON.stringify(response.body)}`,
      expected: 'HTTP 2xx',
      received: response.body,
    })
  }

  /** The deployment's firmware source (the launcher's image) that `prepareFirmware` downloads from. */
  firmwareSourceUrl(): string | undefined {
    return this.csms.env.firmware?.sourceUrl
  }

  /**
   * Operator firmware preparation: trust the manufacturer root, then ask the CSMS to download
   * the image from the deployment's firmware source and verify the signature over it. Returns
   * the location of the CSMS's own verified copy, which is what UpdateFirmware may carry.
   */
  async prepareFirmware(signing: { signingCertificate: string; signature: string; manufacturerRoot: string }): Promise<string> {
    const source = this.csms.env.firmware?.sourceUrl
    if (!source) {
      throw new BlockedError('firmware source', 'The test CSMS was started without a firmware source; restart it with scripts/backend.ts')
    }
    await this.enrollTrustAnchor('Manufacturer', signing.manufacturerRoot)
    const body = await this.securityConfiguration(
      '/firmware/prepare',
      { source_url: source, signing_certificate: signing.signingCertificate, signature: signing.signature },
      'firmware preparation',
    )
    return String(body.location)
  }

  /** Moves the station to security profile 3 with the given client certificate chain (leaf first). */
  activateProfile3(certificateChainPem: string): Promise<Json> {
    return this.securityConfiguration('/profile3', { certificate_chain: certificateChainPem }, 'security profile 3 activation')
  }

  /**
   * Certificate management commands through the operator endpoint: InstallCertificate,
   * DeleteCertificate, GetInstalledCertificateIds and TriggerMessage (certificate signing triggers
   * only; for OCPP 1.6 the CSMS sends it as the Security Whitepaper's ExtendedTriggerMessage).
   */
  async certificateOperation(action: 'InstallCertificate' | 'DeleteCertificate' | 'GetInstalledCertificateIds' | 'TriggerMessage', payload: Json): Promise<QueuedCommand> {
    // The product deletes by the hash data the operator supplies; it never computes it (PASS-THROUGH).
    if (action === 'DeleteCertificate') this.passthrough.add('DeleteCertificate.certificateHashData')
    const response = await this.rest('POST', this.securityPath('/certificate-operations'), {
      request_id: randomUUID(),
      transport: 'native',
      action,
      payload,
    })
    const body = (response.body ?? {}) as Json
    if (response.ok) return { messageId: String(body.message_id ?? body.id ?? ''), raw: body }
    if (response.status === 404 || response.status === 405) throw new BlockedError(`operator-triggered ${action}`, `HTTP ${response.status}`)
    throw new FailError({
      message: `The CSMS refused the operator request ${action}: HTTP ${response.status} ${JSON.stringify(body)}`,
      expected: `HTTP 2xx and a ${action}Request sent to the station`,
      received: body,
    })
  }

  /**
   * OCPP 1.6 ExtendedTriggerMessage.req (Security Whitepaper), e.g. SignChargePointCertificate: the
   * product sends it for the certificate-operations TriggerMessage of a 1.6 station.
   */
  extendedTriggerMessage(requestedMessage: string): Promise<QueuedCommand> {
    return this.certificateOperation('TriggerMessage', { requestedMessage })
  }

  /**
   * InstallCertificateRequest for a CA certificate. The product only installs a CA its
   * operator told it to trust, so the matching trust anchor is enrolled first (configuration).
   */
  async installCertificate(certificateType: string, certificatePem: string): Promise<QueuedCommand> {
    const purpose = ({ CSMSRootCertificate: 'ChargingStation', CentralSystemRootCertificate: 'ChargingStation', ManufacturerRootCertificate: 'Manufacturer', V2GRootCertificate: 'V2G', MORootCertificate: 'V2G' } as const)[
      certificateType as 'CSMSRootCertificate'
    ]
    if (purpose) await this.enrollTrustAnchor(purpose, certificatePem)
    return this.certificateOperation('InstallCertificate', { certificateType, certificate: certificatePem })
  }

  /**
   * Smart-charging configuration an operator completes before the CSMS plans for an EV
   * (ISO 15118 scripts): station power (setup wizard), site power limit and the station's
   * energy policy. Idempotent per station. BLOCKED when an endpoint is missing or refuses.
   */
  async enableEnergyPolicy(connectorId = 1, powerKw = 22): Promise<void> {
    if (this.energyPolicyEnabled) return
    const blocked = (what: string, response: RestResponse) => {
      throw new BlockedError(what, `HTTP ${response.status} ${JSON.stringify(response.body).slice(0, 300)}`)
    }
    await this.setSitePowerLimit(connectorId, powerKw, powerKw)
    const policy = await this.rest('PUT', `/api/v1/smart-charging/chargers/${this.station.chargerId}/energy-policy`, {
      enabled: true,
      allowed_energy_transfer: ['AC_single_phase', 'AC_two_phase', 'AC_three_phase'],
      max_import_w: powerKw * 1000,
      max_export_w: 0,
      ac_voltage_v: 230,
      ac_phases: 3,
      horizon_seconds: 3600,
      dynamic_update_seconds: 300,
      operation_mode: 'ChargingOnly',
      der_controls: [],
    })
    if (!policy.ok) blocked('energy policy configuration', policy)
    this.energyPolicyEnabled = true
  }

  private energyPolicyEnabled = false

  /**
   * The product's own smart charging without an energy policy: station power (setup wizard),
   * then a power limit on the station's location, which makes the CSMS rebalance and send a
   * TxProfile of its own to every running transaction there. Returns the power-limit answer
   * (distribution). BLOCKED when an endpoint is missing or refuses.
   */
  async setSitePowerLimit(connectorId: number, siteKw: number, connectorKw = 22): Promise<Json> {
    const blocked = (what: string, response: RestResponse): never => {
      throw new BlockedError(what, `HTTP ${response.status} ${JSON.stringify(response.body).slice(0, 300)}`)
    }
    const setup = await this.rest('PUT', `/api/v1/chargers/${this.station.chargerId}/onboarding/complete`, {
      name: `Harness ${this.station.identity}`.slice(0, 100),
      price_per_kwh: 100,
      currency: 'ARS',
      is_public: false,
      connectors: [{ id: connectorId, connector_type: 'Type2', power_kw: connectorKw }],
    })
    if (!setup.ok) blocked('station setup (power)', setup)
    const locations = await this.rest('GET', '/api/v1/locations/my')
    const body = locations.body as Json | Json[] | null
    const list = (Array.isArray(body) ? body : ((body?.locations ?? body?.data ?? body?.items) as Json[] | undefined)) ?? []
    const locationId = list[0]?.id as string | undefined
    if (!locations.ok || !locationId) blocked('site power limit (no location)', locations)
    const site = await this.rest('POST', `/api/v1/smart-charging/locations/${locationId}/power-limit`, { name: 'Harness site limit', max_site_power_kw: siteKw })
    if (!site.ok) blocked('site power limit', site)
    return (site.body ?? {}) as Json
  }

  // CSMS-side configuration and observation ────────────────────────────────

  /**
   * The station setup an operator completes in the product (PUT /chargers/{id}/onboarding/complete):
   * name, price and, per connector number, the plug type and power. OCPP 1.6 has no message that
   * carries the plug type or power, so a 1.6 station's connectors only get them through this. The
   * CSMS creates a connector from the station's first StatusNotification for it (type "Unknown",
   * needs_review) and refuses the setup of a connector it has not seen yet (UNKNOWN_CONNECTOR):
   * call it after the station reported its connectors (e.g. after Booted).
   */
  async configureConnectors(connectors: Array<{ id: number; connectorType: string; powerKw: number }>): Promise<void> {
    const response = await this.rest('PUT', `/api/v1/chargers/${this.station.chargerId}/onboarding/complete`, {
      name: `Harness ${this.station.identity}`.slice(0, 100),
      price_per_kwh: 100,
      currency: 'ARS',
      is_public: false,
      connectors: connectors.map((connector) => ({ id: connector.id, connector_type: connector.connectorType, power_kw: connector.powerKw })),
    })
    if (!response.ok) {
      throw new Error(`Station setup (connectors) failed: HTTP ${response.status} ${JSON.stringify(response.body)}`)
    }
  }


  /** Makes `idToken` a known, valid token for this station's operator (RFID allow-list). */
  async registerIdToken(idToken: IdToken, label = 'harness'): Promise<void> {
    const response = await this.rest('POST', '/api/v1/rfid', { id_token: idToken.idToken, label })
    if (!response.ok) {
      throw new BlockedError('configure a valid idToken', `POST /rfid answered HTTP ${response.status} ${JSON.stringify(response.body)}`)
    }
  }

  /** Result the CSMS recorded for a command it sent (status, response payload, error). */
  async commandAttempt(messageId: string): Promise<Json | undefined> {
    const response = await this.rest('GET', `/api/v1/ocpp/${this.station.chargerId}/commands/${messageId}`)
    return response.ok ? (response.body as Json) : undefined
  }

  /** Polls the CSMS record of a command until it reaches a final state. */
  async waitCommandAttempt(messageId: string, timeoutMs = 5000): Promise<Json | undefined> {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      const attempt = await this.commandAttempt(messageId)
      if (attempt && attempt.status !== 'sent' && attempt.status !== 'queued' && attempt.status !== 'pending') return attempt
      if (Date.now() > deadline) return attempt
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }

  async chargerStatus(): Promise<Json | undefined> {
    const response = await this.rest('GET', `/api/v1/chargers/${this.station.chargerId}/status`)
    return response.ok ? (response.body as Json) : undefined
  }

  async deviceModel(): Promise<Json | undefined> {
    const response = await this.rest('GET', `/api/v1/chargers/${this.station.chargerId}/device-model`)
    return response.ok ? (response.body as Json) : undefined
  }

  async sessions(): Promise<unknown> {
    const response = await this.rest('GET', `/api/v1/chargers/${this.station.chargerId}/sessions`)
    return response.ok ? response.body : undefined
  }
}
