/**
 * The "Reusable states" of OCPP 2.0.1 Part 6 for System Under Test = CSMS (Part 6 ed.4,
 * printed pages 609 and 902-914). Each method executes the official steps and tool
 * validations of the state, then records the resulting state exactly as the document's
 * "Post scenario validations" say. Step labels are "<State>.<n>" with the official numbers.
 *
 * All fourteen states of the CSMS list are implemented. The parameters (EVSE, idToken,
 * certificate type, ...) default to the configured values of the Test System.
 */
import { generateCsr, verifyIssuedChain, type CertificateAndKey } from '../pki/testPki.ts'
import { certificateHashData } from '../station/cert.ts'
import type { ConnectorStatus, IdToken } from '../station/model.ts'
import { HarnessError } from '../station/station.ts'
import type { TestContext } from './context.ts'

export type ReusableStateName =
  | 'Booted'
  | 'Reserved'
  | 'Unavailable'
  | 'EVConnectedPreSession'
  | 'Authorized'
  | 'EnergyTransferStarted'
  | 'EnergyTransferSuspended'
  | 'StopAuthorized'
  | 'EVConnectedPostSession'
  | 'EVDisconnected'

type Json = Record<string, unknown>

/** Which EVSE / connector / idToken a transaction state acts on (default: the configured ones). */
export interface TransactionTarget {
  evseId?: number
  connectorId?: number
  idToken?: IdToken
}

/** `<Configured values from mock EV>` of the ISO 15118 scripts. */
export const MOCK_EV = {
  maxScheduleTuples: 3,
  chargingNeeds: {
    requestedEnergyTransfer: 'AC_three_phase',
    acChargingParameters: { energyAmount: 20000, evMinCurrent: 6, evMaxCurrent: 32, evMaxVoltage: 230 },
  },
} as const

/** Same certificate, whatever the line breaks / trailing whitespace of the PEM. */
export function samePem(a: unknown, b: string): boolean {
  const normalize = (value: string) => value.replace(/\s+/g, '')
  return typeof a === 'string' && normalize(a) === normalize(b)
}

export class ReusableStates {
  /** Last reusable state reached ("State is ..." in the scripts). */
  current: ReusableStateName | 'Initial' = 'Initial'
  /** The `EVConnected` flag used by EnergyTransferStarted. */
  evConnected = false
  private readonly t: TestContext

  constructor(t: TestContext) {
    this.t = t
  }

  /** Brings the station to `name`, executing whatever the official definition requires first. */
  async reach(name: ReusableStateName): Promise<void> {
    if (this.current === name) return
    if (this.current === 'Initial') await this.booted()
    if (name === 'Booted') return
    const method: Record<Exclude<ReusableStateName, 'Booted'>, () => Promise<unknown>> = {
      Reserved: () => this.reserved(),
      Unavailable: () => this.unavailable(),
      EVConnectedPreSession: () => this.evConnectedPreSession(),
      Authorized: () => this.authorized(),
      EnergyTransferStarted: () => this.energyTransferStarted(),
      EnergyTransferSuspended: () => this.energyTransferSuspended(),
      StopAuthorized: () => this.stopAuthorized(),
      EVConnectedPostSession: () => this.evConnectedPostSession(),
      EVDisconnected: () => this.evDisconnected(),
    }
    await method[name]()
  }

  /**
   * The reusable states of Part 6 (Booted, Reserved, Unavailable, EVConnectedPreSession,
   * EnergyTransferStarted, EVDisconnected) list two messages for every connector status change:
   * StatusNotificationRequest and NotifyEventRequest (trigger Delta, component Connector,
   * variable AvailabilityState, actualValue = the status). Both are sent inside `body`.
   */
  private async withStatusEvents<T>(body: () => Promise<T>): Promise<T> {
    const previous = this.t.station.notifyEventForStatus
    this.t.station.notifyEventForStatus = true
    try {
      return await body()
    } finally {
      this.t.station.notifyEventForStatus = previous
    }
  }

  private async connectorStatus(label: string, status: ConnectorStatus, evseId?: number, connectorId?: number): Promise<void> {
    const { t } = this
    await t.step(label, `Test System notifies connector status ${status} (StatusNotification and NotifyEvent AvailabilityState); CSMS responds accordingly`, () =>
      this.withStatusEvents(() => t.station.notifyConnectorStatus(evseId ?? t.cfg.evseId, connectorId ?? t.cfg.connectorId, status)),
    )
  }

  /** Booted: the station is power cycled and ends idle (page 609). */
  async booted(): Promise<void> {
    const { t } = this
    if (!t.station.isConnected) {
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must accept the WebSocket connection of a registered station with valid credentials', {
        expected: 'HTTP 101',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    }
    await t.step('Booted.1-2', 'BootNotificationRequest reason PowerUp; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('Booted.3-4', 'Test System notifies the current state of all connectors (StatusNotification and NotifyEvent AvailabilityState); CSMS responds accordingly', () =>
      this.withStatusEvents(() => t.station.notifyAllConnectors()),
    )
    this.current = 'Booted'
    this.evConnected = false
  }

  /** Reserved: a reservation for a specified EVSE (page 902). */
  async reserved(evseId?: number): Promise<{ reservationId: number }> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    const evse = evseId ?? t.cfg.evseId
    const call = await t.csmsCall({
      step: 'Reserved.1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(evse, t.cfg.validIdToken.idToken, new Date(Date.now() + 3_600_000).toISOString()),
      validate: (request) => {
        t.equal(request.evseId, evse, 'ReserveNowRequest.evseId')
        t.absent(request.connectorType, 'ReserveNowRequest.connectorType')
        t.equal(t.get(request, 'idToken.idToken'), t.cfg.validIdToken.idToken, 'ReserveNowRequest.idToken.idToken')
        t.equal(t.get(request, 'idToken.type'), t.cfg.validIdToken.type, 'ReserveNowRequest.idToken.type')
      },
      respond: { status: 'Accepted' },
    })
    await this.connectorStatus('Reserved.3-4', 'Reserved', evse)
    this.current = 'Reserved'
    return { reservationId: call.payload.id as number }
  }

  /** Unavailable: station / EVSE / connector set Inoperative (page 903). */
  async unavailable(scope: { evseId?: number } = {}): Promise<void> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    await t.csmsCall({
      step: 'Unavailable.1-2',
      action: 'ChangeAvailability',
      trigger: () => (scope.evseId !== undefined ? t.csms.changeAvailabilityEvse('Inoperative', scope.evseId) : t.csms.changeAvailability('Inoperative', 0)),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Inoperative', 'ChangeAvailabilityRequest.operationalStatus')
        if (scope.evseId !== undefined) t.equal(t.get(request, 'evse.id'), scope.evseId, 'ChangeAvailabilityRequest.evse.id')
        t.absent(t.get(request, 'evse.connectorId'), 'ChangeAvailabilityRequest.evse.connectorId')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('Unavailable.3-4', 'Test System notifies Unavailable for the affected connectors (StatusNotification and NotifyEvent AvailabilityState); CSMS responds accordingly', () =>
      this.withStatusEvents(async () => {
        for (const evse of t.station.model.evses) {
          if (scope.evseId !== undefined && evse.id !== scope.evseId) continue
          for (const connector of evse.connectors) await t.station.notifyConnectorStatus(evse.id, connector.id, 'Unavailable')
        }
      }),
    )
    this.current = 'Unavailable'
  }

  /** EVConnectedPreSession: EV and EVSE are connected (page 904). */
  async evConnectedPreSession(options: { withMeterValue?: boolean } & Omit<TransactionTarget, 'idToken'> = {}): Promise<Json> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    const evseId = options.evseId ?? t.cfg.evseId
    const connectorId = options.connectorId ?? t.cfg.connectorId
    await this.connectorStatus('EVConnectedPreSession.1-2', 'Occupied', evseId, connectorId)
    const response = await t.step('EVConnectedPreSession.3-4', 'TransactionEventRequest CablePluggedIn / EVConnected; TransactionEventResponse', () =>
      t.station.transactionEvent({
        eventType: this.current === 'Authorized' ? 'Updated' : 'Started',
        triggerReason: 'CablePluggedIn',
        chargingState: 'EVConnected',
        evseId,
        connectorId,
        // TC_J_07/J_08 ask for the Transaction.Begin sample in this event; the plain state does not.
        ...(options.withMeterValue ? { meterValue: [t.station.sampledMeterValue(evseId, 'Transaction.Begin')] } : {}),
      }),
    )
    this.current = 'EVConnectedPreSession'
    this.evConnected = true
    return response
  }

  /** Authorized: the EV driver is locally authorized (page 905). */
  async authorized(target: TransactionTarget = {}): Promise<Json> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    const idToken = target.idToken ?? t.cfg.validIdToken
    const evseId = target.evseId ?? t.cfg.evseId
    const connectorId = target.connectorId ?? t.cfg.connectorId
    await t.step('Authorized.1-2', 'AuthorizeRequest with the configured valid idToken; AuthorizeResponse', async () => {
      const response = await t.station.authorize(idToken)
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'AuthorizeResponse.idTokenInfo.status')
    })
    const response = await t.step('Authorized.3-4', 'TransactionEventRequest triggerReason Authorized with idToken; TransactionEventResponse', async () => {
      // Updated only when this EVSE already has the transaction opened by EVConnectedPreSession.
      const started = !(this.current === 'EVConnectedPreSession' && t.station.ongoingTransaction(evseId))
      const result = await t.station.transactionEvent({
        eventType: started ? 'Started' : 'Updated',
        triggerReason: 'Authorized',
        idToken,
        ...(started ? { evseId, connectorId } : { transactionId: t.station.ongoingTransaction(evseId)?.id }),
      })
      t.equal(t.get(result, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
      return result
    })
    this.current = 'Authorized'
    return response
  }

  /** EnergyTransferStarted: energy flows between EV and EVSE (page 906). */
  async energyTransferStarted(target: TransactionTarget = {}): Promise<Json> {
    const { t } = this
    // From EnergyTransferSuspended the transaction is still authorized and the EV still plugged
    // in: executing Authorized again would open a second transaction on the EVSE, so only the
    // energy transfer is resumed (steps 5-6).
    const resuming = this.current === 'EnergyTransferSuspended' && t.station.ongoingTransaction(target.evseId ?? t.cfg.evseId) !== undefined
    if (this.current !== 'Authorized' && !resuming) await this.authorized(target)
    const evseId = target.evseId ?? t.cfg.evseId
    const connectorId = target.connectorId ?? t.cfg.connectorId
    if (!this.evConnected) {
      await this.connectorStatus('EnergyTransferStarted.1-2', 'Occupied', evseId, connectorId)
      await t.step('EnergyTransferStarted.3-4', 'TransactionEventRequest CablePluggedIn / EVConnected (Updated); TransactionEventResponse', () =>
        t.station.transactionEvent({
          eventType: 'Updated',
          triggerReason: 'CablePluggedIn',
          chargingState: 'EVConnected',
          evseId,
          connectorId,
        }),
      )
      this.evConnected = true
    }
    const response = await t.step('EnergyTransferStarted.5-6', 'TransactionEventRequest ChargingStateChanged / Charging (Updated); TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'Charging', transactionId: t.station.ongoingTransaction(evseId)?.id }),
    )
    this.current = 'EnergyTransferStarted'
    return response
  }

  /**
   * "State is EnergyTransferStarted" on a further EVSE while another one keeps its own
   * transaction (multi-EVSE scripts such as TC_C_47..C_49). Executes the official steps of
   * Authorized and EnergyTransferStarted for `evseId` and `idToken` without changing
   * `current`, which keeps describing the configured EVSE. Step labels carry the EVSE.
   */
  async energyTransferStartedOn(evseId: number, idToken: IdToken, connectorId = 1): Promise<Json> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    if (t.station.ongoingTransaction(evseId)) throw new HarnessError(`EVSE ${evseId} already has a transaction`)
    const label = (state: string, n: string) => `${state}(EVSE ${evseId}).${n}`
    await t.step(label('Authorized', '1-2'), 'AuthorizeRequest with the idToken; AuthorizeResponse', async () => {
      const response = await t.station.authorize(idToken)
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'AuthorizeResponse.idTokenInfo.status')
    })
    await t.step(label('Authorized', '3-4'), 'TransactionEventRequest Authorized (Started) with idToken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Started', triggerReason: 'Authorized', idToken, evseId, connectorId })
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
    })
    await t.step(label('EnergyTransferStarted', '1-2'), `Test System notifies connector status Occupied on EVSE ${evseId}`, () =>
      t.station.notifyConnectorStatus(evseId, connectorId, 'Occupied'),
    )
    await t.step(label('EnergyTransferStarted', '3-4'), 'TransactionEventRequest CablePluggedIn / EVConnected (Updated); TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'CablePluggedIn', chargingState: 'EVConnected', evseId, connectorId }),
    )
    return t.step(label('EnergyTransferStarted', '5-6'), 'TransactionEventRequest ChargingStateChanged / Charging (Updated); TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'Charging', transactionId: t.station.ongoingTransaction(evseId)?.id }),
    )
  }

  /** EnergyTransferSuspended: energy transfer suspended by the EV (page 907). */
  async energyTransferSuspended(): Promise<Json> {
    const { t } = this
    if (this.current !== 'EnergyTransferStarted') await this.energyTransferStarted()
    await t.sleep(t.cfg.transactionDurationMs)
    const response = await t.step('EnergyTransferSuspended.1-2', 'TransactionEventRequest ChargingStateChanged / SuspendedEV; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'SuspendedEV' }),
    )
    this.current = 'EnergyTransferSuspended'
    return response
  }

  /** StopAuthorized: the session is authorized to stop (page 908). */
  async stopAuthorized(): Promise<Json> {
    const { t } = this
    if (this.current !== 'EnergyTransferStarted') await this.energyTransferStarted()
    await t.sleep(t.cfg.transactionDurationMs)
    t.station.addEnergy(t.cfg.evseId, t.cfg.energyPerIntervalWh)
    const response = await t.step('StopAuthorized.1-2', 'TransactionEventRequest triggerReason StopAuthorized (Updated); TransactionEventResponse', async () => {
      const result = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'StopAuthorized', idToken: t.cfg.validIdToken })
      t.equal(t.get(result, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
      return result
    })
    this.current = 'StopAuthorized'
    return response
  }

  /** EVConnectedPostSession: energy transfer stopped, not authorized to resume (page 909). */
  async evConnectedPostSession(): Promise<Json> {
    const { t } = this
    if (this.current !== 'StopAuthorized') await this.stopAuthorized()
    const response = await t.step('EVConnectedPostSession.1-2', 'TransactionEventRequest ChargingStateChanged / EVConnected (Updated); TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'EVConnected' }),
    )
    this.current = 'EVConnectedPostSession'
    return response
  }

  /** EVDisconnected: EV and EVSE disconnected after the stop was authorized (page 910). */
  /**
   * EVDisconnected: EV and EVSE disconnected after the stop was authorized (page 910).
   * `meterValue`: samples a script wants in the Ended event before the Transaction.End sample
   * (TC_J_03/J_04/J_10/J_11); `transactionEnd` builds the final sample (e.g. signed).
   */
  async evDisconnected(options: { meterValue?: Json[]; transactionEnd?: (sample: Json) => Json } = {}): Promise<Json> {
    const { t } = this
    if (this.current !== 'EVConnectedPostSession') await this.evConnectedPostSession()
    await this.connectorStatus('EVDisconnected.1-2', 'Available')
    const end = t.station.sampledMeterValue(t.cfg.evseId, 'Transaction.End')
    const response = await t.step('EVDisconnected.3-4', 'TransactionEventRequest EVCommunicationLost / Idle / EVDisconnected (Ended); TransactionEventResponse', () =>
      t.station.transactionEvent({
        eventType: 'Ended',
        triggerReason: 'EVCommunicationLost',
        chargingState: 'Idle',
        stoppedReason: 'EVDisconnected',
        meterValue: [...(options.meterValue ?? []), options.transactionEnd ? options.transactionEnd(end) : end],
      }),
    )
    this.current = 'EVDisconnected'
    this.evConnected = false
    return response
  }

  /**
   * GetInstalledCertificates (page 909): the operator asks for the installed certificates of
   * `certificateTypes`; the Test System answers Accepted with the hash data of its configured
   * certificates of those types (or `respond`, when a script dictates another answer).
   */
  async getInstalledCertificates(
    certificateTypes: readonly string[],
    options: { respond?: Json | ((request: Json) => Json); label?: string; hashAlgorithm?: 'SHA256' | 'SHA384' | 'SHA512' } = {},
  ): Promise<Json> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    const label = options.label ?? 'GetInstalledCertificates'
    const call = await t.csmsCall({
      step: `${label}.1-2`,
      action: 'GetInstalledCertificateIds',
      trigger: () => t.csms.sendAction('GetInstalledCertificateIds', { certificateType: [...certificateTypes] }),
      validate: (request) => {
        const received = [...((request.certificateType as string[] | undefined) ?? [])].sort()
        t.equal(received, [...certificateTypes].sort(), 'GetInstalledCertificateIdsRequest.certificateType')
      },
      respond: (request) => {
        if (typeof options.respond === 'function') return options.respond(request)
        if (options.respond) return options.respond
        const chain = t.station.model.certificates
          .filter((c) => certificateTypes.includes(c.certificateType))
          .map((c) => ({ certificateType: c.certificateType, certificateHashData: certificateHashData(c.pem, undefined, options.hashAlgorithm ?? 'SHA256') }))
        if (chain.length === 0) throw new HarnessError(`GetInstalledCertificates: the Test System has no configured certificate of type ${certificateTypes.join(', ')}`)
        return { status: 'Accepted', certificateHashDataChain: chain }
      },
    })
    return call.payload
  }

  /**
   * CertificateInstalled (page 910): the operator asks the CSMS to install the configured
   * certificate; the request must carry exactly that certificate and type; the Test System
   * stores it and answers Accepted.
   */
  async certificateInstalled(certificate: { certificateType: string; pem: string }, label = 'CertificateInstalled'): Promise<void> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    const call = await t.csmsCall({
      step: `${label}.1-2`,
      action: 'InstallCertificate',
      trigger: () => t.csms.installCertificate(certificate.certificateType, certificate.pem),
      validate: (request) => {
        t.equal(request.certificateType, certificate.certificateType, 'InstallCertificateRequest.certificateType')
        t.assert(samePem(request.certificate, certificate.pem), 'InstallCertificateRequest.certificate must be the configured certificate of the specified certificateType', {
          expected: certificate.pem,
          received: request.certificate,
        })
      },
    })
    if (t.get(call.response, 'status') !== 'Accepted') throw new HarnessError(`CertificateInstalled: the Test System answered ${JSON.stringify(call.response)}`)
  }

  /**
   * ISO15118SmartCharging (page 911). Needs an ongoing transaction on the configured EVSE.
   * Before the needs are sent the operator enables the station's energy policy (product
   * configuration through REST; without it the CSMS answers Rejected/NotConfigured).
   */
  async iso15118SmartCharging(label = 'ISO15118SmartCharging'): Promise<{ transactionId: string; profile: Json; schedule: Json }> {
    const { t } = this
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new HarnessError('ISO15118SmartCharging needs an ongoing transaction (Authorized and EVConnectedPreSession)')
    await t.csms.enableEnergyPolicy(t.cfg.connectorId)
    t.note('Configuration: the operator enabled the energy policy of the station and the site limit (REST); the product answers NotifyEVChargingNeeds Rejected/NotConfigured without it.')
    // "If NotifyEVChargingNeedsResponseStatus was Processing, the Test System will wait 60 seconds."
    const profileCall = t.station.expectCall('SetChargingProfile', {
      step: `${label}.3-4`,
      match: (request) => (request.chargingProfile as Json | undefined)?.chargingProfilePurpose === 'TxProfile',
      validate: (request) => {
        t.equal(t.get(request, 'chargingProfile.chargingProfilePurpose'), 'TxProfile', 'SetChargingProfileRequest.chargingProfilePurpose')
        t.equal(t.get(request, 'chargingProfile.transactionId'), transaction.id, 'SetChargingProfileRequest.transactionId')
      },
      respond: { status: 'Accepted' },
      timeoutMs: 60_000,
    })
    profileCall.catch(() => undefined)
    await t.step(`${label}.1-2`, 'NotifyEVChargingNeedsRequest (mock EV); NotifyEVChargingNeedsResponse', async () => {
      const response = await t.station.send('NotifyEVChargingNeeds', {
        evseId: t.cfg.evseId,
        maxScheduleTuples: MOCK_EV.maxScheduleTuples,
        chargingNeeds: MOCK_EV.chargingNeeds,
      })
      t.oneOf(response.status, ['Accepted', 'Processing'], 'NotifyEVChargingNeedsResponse.status')
    })
    const call = await profileCall
    const profile = call.payload.chargingProfile as Json
    const chargingSchedule = ((profile.chargingSchedule as Json[] | undefined) ?? [])[0]
    if (!chargingSchedule) t.fail('SetChargingProfileRequest.chargingProfile.chargingSchedule must contain a schedule', { received: profile })
    const schedule = { timeBase: t.station.now(), evseId: t.cfg.evseId, chargingSchedule }
    await t.step(`${label}.5-6`, 'NotifyEVChargingScheduleRequest with the schedule of step 3; NotifyEVChargingScheduleResponse', async () => {
      const response = await t.station.send('NotifyEVChargingSchedule', schedule)
      t.equal(response.status, 'Accepted', 'NotifyEVChargingScheduleResponse.status')
    })
    await t.step(`${label}.7-8`, 'TransactionEventRequest ChargingStateChanged / Charging; TransactionEventResponse', () =>
      t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'Charging' }),
    )
    return { transactionId: transaction.id, profile, schedule }
  }

  /**
   * RenewChargingStationCertificate (page 912), A02/A03: TriggerMessage
   * SignChargingStationCertificate, SignCertificate with a new CSR (Accepted), CertificateSigned
   * with a certificate generated from that CSR and signed by the configured CSMS root
   * (`t.cfg.stationCa`). Returns the new certificate with its key; the station keeps it.
   */
  async renewChargingStationCertificate(label = 'RenewChargingStationCertificate'): Promise<CertificateAndKey> {
    const { t } = this
    if (this.current === 'Initial') await this.booted()
    const root = t.cfg.stationCa
    if (!root) throw new HarnessError('RenewChargingStationCertificate needs the configured CSMS root (t.cfg.stationCa); restart the backend with bun run backend:up')
    const csr = generateCsr({ commonName: t.station.id, organization: t.cfg.vendorName })
    await t.csmsCall({
      step: `${label}.1-2`,
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('SignChargingStationCertificate'),
      validate: (request) => t.equal(request.requestedMessage, 'SignChargingStationCertificate', 'TriggerMessageRequest.requestedMessage'),
      respond: { status: 'Accepted' },
    })
    const signed = t.station.expectCall('CertificateSigned', {
      step: `${label}.5-6`,
      validate: (request) => {
        const verdict = verifyIssuedChain(String(request.certificateChain ?? ''), root.pem, csr.key)
        t.assert(verdict.ok, 'CertificateSignedRequest.certificateChain must be the certificate generated from the CSR of step 3 and signed by the configured CSMS root certificate', {
          expected: 'chain verifying to the configured root, leaf with the CSR key',
          received: verdict.ok ? 'ok' : verdict.reason,
        })
        t.equal(request.certificateType, 'ChargingStationCertificate', 'CertificateSignedRequest.certificateType')
      },
      respond: { status: 'Accepted' },
    })
    signed.catch(() => undefined)
    await t.step(`${label}.3-4`, 'SignCertificateRequest with a new CSR; SignCertificateResponse', async () => {
      const response = await t.station.send('SignCertificate', { csr: csr.pem, certificateType: 'ChargingStationCertificate' })
      t.equal(response.status, 'Accepted', 'SignCertificateResponse.status')
    })
    const call = await t.step(`${label}.5-6`, 'CSMS sends CertificateSignedRequest; Test System responds Accepted', () => signed)
    const chain = String(call.payload.certificateChain)
    const model = t.station.model
    model.certificates = model.certificates.filter((c) => c.certificateType !== 'ChargingStationCertificate')
    model.certificates.push({ certificateType: 'ChargingStationCertificate', pem: chain, hashData: certificateHashData(chain) })
    return { pem: chain, key: csr.key }
  }
}
