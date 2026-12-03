/**
 * Default behaviour of a CONFORMANT OCPP 1.6 Charge Point for every action a Central System may
 * initiate: the 19 of OCPP 1.6 edition 2 (chapter 5, "Operations initiated by Central System",
 * DataTransfer included) and the 7 of the Security Whitepaper. Same contract as handlers201.ts:
 * a pure function of the model and the request that returns the response and, optionally, the
 * station-initiated messages the specification makes the Charge Point send afterwards.
 *
 * Follow-ups run for unsolicited calls (and on request for scripted ones): TriggerMessage and
 * ExtendedTriggerMessage send the requested message, ChangeAvailability reports the new
 * status, ReserveNow / CancelReservation report Reserved / Available, Reset stops the ongoing
 * transactions and reboots, GetDiagnostics / GetLog report the upload. Everything else a
 * scripted case does explicitly as numbered steps.
 */
import { certificateHashData, isPemCertificate } from './cert.ts'
import {
  applyScheduledAvailability16,
  findConnector16,
  getConfiguration16,
  ongoingTransaction16,
  reportedStatus16,
  type ChargePointStatus,
  type StationModel16,
} from './model16.ts'

type Json = Record<string, unknown>

/** What a 1.6 follow-up may do. Implemented by Station16. */
export interface StationOps16 {
  readonly model: StationModel16
  send(action: string, payload: Json): Promise<Json>
  now(): string
  statusNotification(connectorId: number, status: ChargePointStatus): Promise<void>
  /** BootNotification; the response is recorded in the model. */
  boot(): Promise<Json>
  /** MeterValues of `connectorId` with one sample of `context` (transactionId when one is ongoing). */
  sampledMeterValues(connectorId: number, context: string): Promise<void>
  /** Stops the ongoing transactions with `reason`, closes the socket, reconnects, boots, reports every connector. */
  reboot(reason: 'HardReset' | 'SoftReset'): Promise<void>
  createCsr(commonName: string): string
}

export interface HandlerOutcome16 {
  response: Json
  followUp?: (station: StationOps16) => Promise<void>
}

export type Handler16 = (model: StationModel16, request: Json) => HandlerOutcome16

const reply = (response: Json, followUp?: HandlerOutcome16['followUp']): HandlerOutcome16 => ({ response, followUp })
const status = (value: string, followUp?: HandlerOutcome16['followUp']) => reply({ status: value }, followUp)

/** Connector ids a TriggerMessage/ExtendedTriggerMessage addresses: one, or every connector when omitted. */
function triggerTargets(model: StationModel16, connectorId: unknown): number[] | undefined {
  if (connectorId === undefined) return model.connectors.map((connector) => connector.id)
  if (connectorId === 0) return [0]
  return findConnector16(model, connectorId as number) ? [connectorId as number] : undefined
}

async function sendTriggered(station: StationOps16, requestedMessage: string, targets: number[]): Promise<void> {
  switch (requestedMessage) {
    case 'BootNotification':
      await station.boot()
      return
    case 'Heartbeat':
      await station.send('Heartbeat', {})
      return
    case 'StatusNotification':
      for (const id of targets) await station.statusNotification(id, reportedStatus16(station.model, id))
      return
    case 'MeterValues':
      for (const id of targets.filter((target) => target !== 0)) await station.sampledMeterValues(id, 'Trigger')
      return
    case 'DiagnosticsStatusNotification':
      await station.send('DiagnosticsStatusNotification', { status: 'Idle' })
      return
    case 'FirmwareStatusNotification':
      await station.send('FirmwareStatusNotification', { status: 'Idle' })
      return
    case 'LogStatusNotification':
      await station.send('LogStatusNotification', { status: 'Idle' })
      return
    case 'SignChargePointCertificate':
      await station.send('SignCertificate', { csr: station.createCsr(station.model.identity.id) })
      return
  }
}

function validValue(kind: string, value: string): boolean {
  if (kind === 'boolean') return value === 'true' || value === 'false'
  if (kind === 'integer') return /^\d+$/.test(value)
  return true
}

export const handlers16: Record<string, Handler16> = {
  CancelReservation(model, request) {
    const reservation = model.reservations.get(request.reservationId as number)
    if (!reservation) return status('Rejected')
    model.reservations.delete(reservation.reservationId)
    const connector = findConnector16(model, reservation.connectorId)
    if (connector?.status === 'Reserved') connector.status = 'Available'
    return status('Accepted', connector ? (station) => station.statusNotification(connector.id, reportedStatus16(station.model, connector.id)) : undefined)
  },

  ChangeAvailability(model, request) {
    const connectorId = request.connectorId as number
    const operative = request.type === 'Operative'
    const targets = connectorId === 0 ? model.connectors : model.connectors.filter((c) => c.id === connectorId)
    if (connectorId !== 0 && targets.length === 0) return status('Rejected')
    if (targets.some((connector) => connector.transactionId !== undefined)) {
      model.scheduledAvailability.push({ connectorId, operative })
      return status('Scheduled')
    }
    if (connectorId === 0) model.operative = operative
    for (const connector of targets) connector.operative = operative
    applyScheduledAvailability16(model)
    const reported = connectorId === 0 ? [0, ...targets.map((c) => c.id)] : [connectorId]
    return status('Accepted', async (station) => {
      for (const id of reported) await station.statusNotification(id, reportedStatus16(station.model, id))
    })
  },

  ChangeConfiguration(model, request) {
    const entry = model.configuration.find((candidate) => candidate.key === request.key)
    if (!entry) return status('NotSupported')
    const value = String(request.value)
    if (entry.readonly || !validValue(entry.kind, value)) return status('Rejected')
    entry.value = value
    if (entry.key === 'HeartbeatInterval') model.heartbeatIntervalS = Number(value)
    return status('Accepted')
  },

  ClearCache(model) {
    if (getConfiguration16(model, 'AuthorizationCacheEnabled') === 'false') return status('Rejected')
    model.authCache.clear()
    return status('Accepted')
  },

  ClearChargingProfile(model, request) {
    const before = model.chargingProfiles.length
    model.chargingProfiles = model.chargingProfiles.filter(({ connectorId, profile }) => {
      if (request.id !== undefined) return profile.chargingProfileId !== request.id
      if (request.connectorId !== undefined && connectorId !== request.connectorId) return true
      if (request.chargingProfilePurpose !== undefined && profile.chargingProfilePurpose !== request.chargingProfilePurpose) return true
      if (request.stackLevel !== undefined && profile.stackLevel !== request.stackLevel) return true
      return false
    })
    return status(model.chargingProfiles.length < before ? 'Accepted' : 'Unknown')
  },

  DataTransfer() {
    return status('UnknownVendorId')
  },

  GetCompositeSchedule(model, request) {
    const connectorId = request.connectorId as number
    if (connectorId !== 0 && !findConnector16(model, connectorId)) return status('Rejected')
    const applicable = model.chargingProfiles.filter((installed) => installed.connectorId === connectorId || installed.connectorId === 0)
    const scheduleStart = new Date().toISOString()
    if (applicable.length === 0) return reply({ status: 'Accepted', connectorId, scheduleStart })
    const limits = applicable.flatMap(({ profile }) => {
      const schedule = profile.chargingSchedule as Json
      return ((schedule.chargingSchedulePeriod as Json[] | undefined) ?? []).map((period) => ({ unit: schedule.chargingRateUnit as string, limit: period.limit as number }))
    })
    const unit = (request.chargingRateUnit as string | undefined) ?? limits[0]?.unit ?? 'A'
    const sameUnit = limits.filter((entry) => entry.unit === unit)
    const limit = Math.min(...(sameUnit.length ? sameUnit : limits).map((entry) => entry.limit))
    return reply({
      status: 'Accepted',
      connectorId,
      scheduleStart,
      chargingSchedule: { duration: request.duration, startSchedule: scheduleStart, chargingRateUnit: unit, chargingSchedulePeriod: [{ startPeriod: 0, limit }] },
    })
  },

  GetConfiguration(model, request) {
    const asked = request.key as string[] | undefined
    const report = (name: string) => model.configuration.find((entry) => entry.key === name)
    const entries = asked === undefined || asked.length === 0 ? model.configuration.filter((entry) => !entry.writeOnly) : asked.map(report).filter((entry) => entry !== undefined)
    const unknownKey = (asked ?? []).filter((name) => !report(name))
    return reply({
      configurationKey: entries.map((entry) => ({ key: entry.key, readonly: entry.readonly, ...(entry.writeOnly || entry.value === undefined ? {} : { value: entry.value }) })),
      ...(unknownKey.length ? { unknownKey } : {}),
    })
  },

  GetDiagnostics() {
    const fileName = `diagnostics-${Date.now()}.log`
    return reply({ fileName }, async (station) => {
      await station.send('DiagnosticsStatusNotification', { status: 'Uploading' })
      await station.send('DiagnosticsStatusNotification', { status: 'Uploaded' })
    })
  },

  GetLocalListVersion(model) {
    if (getConfiguration16(model, 'LocalAuthListEnabled') === 'false') return reply({ listVersion: -1 })
    return reply({ listVersion: model.localList.version })
  },

  RemoteStartTransaction(model, request) {
    const connectorId = request.connectorId as number | undefined
    if (connectorId !== undefined) {
      const connector = findConnector16(model, connectorId)
      if (!connector || !connector.operative || !model.operative || connector.transactionId !== undefined || connector.status === 'Faulted') return status('Rejected')
    } else if (!model.connectors.some((connector) => connector.operative && connector.transactionId === undefined)) {
      return status('Rejected')
    }
    model.pendingRemoteStart = {
      ...(connectorId !== undefined ? { connectorId } : {}),
      idTag: request.idTag as string,
      ...(request.chargingProfile ? { chargingProfile: request.chargingProfile as Json } : {}),
    }
    return status('Accepted')
  },

  RemoteStopTransaction(model, request) {
    const transaction = model.transactions.get(request.transactionId as number)
    return status(transaction && !transaction.ended ? 'Accepted' : 'Rejected')
  },

  ReserveNow(model, request) {
    const connectorId = request.connectorId as number
    if (connectorId === 0) {
      if (getConfiguration16(model, 'ReserveConnectorZeroSupported') !== 'true') return status('Rejected')
    } else {
      const connector = findConnector16(model, connectorId)
      if (!connector) return status('Rejected')
      if (connector.status === 'Faulted') return status('Faulted')
      if (!connector.operative || !model.operative) return status('Unavailable')
      const existing = [...model.reservations.values()].find((r) => r.connectorId === connectorId)
      if (connector.transactionId !== undefined || (connector.status !== 'Available' && !(connector.status === 'Reserved' && existing?.reservationId === request.reservationId))) {
        return status('Occupied')
      }
      connector.status = 'Reserved'
    }
    model.reservations.set(request.reservationId as number, {
      reservationId: request.reservationId as number,
      connectorId,
      idTag: request.idTag as string,
      ...(request.parentIdTag ? { parentIdTag: request.parentIdTag as string } : {}),
      expiryDate: request.expiryDate as string,
    })
    return status('Accepted', connectorId === 0 ? undefined : (station) => station.statusNotification(connectorId, 'Reserved'))
  },

  Reset(_model, request) {
    const reason = request.type === 'Hard' ? 'HardReset' : 'SoftReset'
    return status('Accepted', (station) => station.reboot(reason))
  },

  SendLocalList(model, request) {
    if (getConfiguration16(model, 'LocalAuthListEnabled') === 'false') return status('NotSupported')
    const entries = (request.localAuthorizationList as Json[] | undefined) ?? []
    if (request.updateType === 'Full') {
      model.localList.entries.clear()
    } else if ((request.listVersion as number) <= model.localList.version) {
      return status('VersionMismatch')
    }
    for (const entry of entries) {
      const idTag = entry.idTag as string
      if (entry.idTagInfo === undefined) model.localList.entries.delete(idTag)
      else model.localList.entries.set(idTag, entry.idTagInfo as Json)
    }
    model.localList.version = request.listVersion as number
    return status('Accepted')
  },

  SetChargingProfile(model, request) {
    const connectorId = request.connectorId as number
    const profile = request.csChargingProfiles as Json
    if (connectorId !== 0 && !findConnector16(model, connectorId)) return status('Rejected')
    if (profile.chargingProfilePurpose === 'TxProfile' && (connectorId === 0 || !ongoingTransaction16(model, connectorId))) return status('Rejected')
    if (profile.chargingProfilePurpose === 'ChargePointMaxProfile' && connectorId !== 0) return status('Rejected')
    model.chargingProfiles = model.chargingProfiles.filter(
      (installed) =>
        installed.profile.chargingProfileId !== profile.chargingProfileId &&
        !(installed.connectorId === connectorId && installed.profile.stackLevel === profile.stackLevel && installed.profile.chargingProfilePurpose === profile.chargingProfilePurpose),
    )
    model.chargingProfiles.push({ connectorId, profile })
    return status('Accepted')
  },

  TriggerMessage(model, request) {
    const targets = triggerTargets(model, request.connectorId)
    if (!targets) return status('Rejected')
    const requestedMessage = request.requestedMessage as string
    return status('Accepted', (station) => sendTriggered(station, requestedMessage, targets))
  },

  UnlockConnector(model, request) {
    return reply({ status: findConnector16(model, request.connectorId as number) ? 'Unlocked' : 'NotSupported' })
  },

  UpdateFirmware() {
    return reply({})
  },

  // Security Whitepaper ──────────────────────────────────────────────────────

  CertificateSigned(model, request) {
    const chain = request.certificateChain
    if (!isPemCertificate(chain)) return status('Rejected')
    model.certificates = model.certificates.filter((c) => c.certificateType !== 'ChargePointCertificate')
    model.certificates.push({ certificateType: 'ChargePointCertificate', pem: chain, hashData: certificateHashData(chain) })
    return status('Accepted')
  },

  DeleteCertificate(model, request) {
    const wanted = request.certificateHashData as Json
    const index = model.certificates.findIndex((c) => c.hashData.serialNumber === wanted.serialNumber && c.hashData.issuerNameHash === wanted.issuerNameHash && c.hashData.issuerKeyHash === wanted.issuerKeyHash)
    if (index < 0) return status('NotFound')
    model.certificates.splice(index, 1)
    return status('Accepted')
  },

  ExtendedTriggerMessage(model, request) {
    const targets = triggerTargets(model, request.connectorId)
    if (!targets) return status('Rejected')
    const requestedMessage = request.requestedMessage as string
    return status('Accepted', (station) => sendTriggered(station, requestedMessage, targets))
  },

  GetInstalledCertificateIds(model, request) {
    const installed = model.certificates.filter((c) => c.certificateType === request.certificateType)
    if (installed.length === 0) return status('NotFound')
    return reply({ status: 'Accepted', certificateHashData: installed.map((c) => c.hashData) })
  },

  GetLog(_model, request) {
    const requestId = request.requestId as number
    return reply({ status: 'Accepted', filename: `${String(request.logType).toLowerCase()}-${requestId}.log` }, async (station) => {
      await station.send('LogStatusNotification', { status: 'Uploading', requestId })
      await station.send('LogStatusNotification', { status: 'Uploaded', requestId })
    })
  },

  InstallCertificate(model, request) {
    const certificate = request.certificate
    if (!isPemCertificate(certificate)) return status('Rejected')
    model.certificates.push({ certificateType: request.certificateType as string, pem: certificate, hashData: certificateHashData(certificate) })
    return status('Accepted')
  },

  SignedUpdateFirmware() {
    return status('Accepted')
  },
}

/** Every action a Central System may initiate in OCPP 1.6 (core + Security Whitepaper). */
export const CSMS_INITIATED_16: readonly string[] = Object.keys(handlers16)
