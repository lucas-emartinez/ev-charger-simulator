/**
 * Default behaviour of a CONFORMANT OCPP 2.0.1 charging station for every action a CSMS may
 * initiate (Part 2, "Messages" initiated by CSMS). Each handler is a pure function of the
 * station model and the request: it mutates the model and returns the response payload, plus
 * an optional `followUp` describing the station-initiated messages the spec makes the station
 * send afterwards (NotifyReport after GetBaseReport, StatusNotification after
 * ChangeAvailability, ...).
 *
 * The Station decides when follow-ups run: always for unsolicited CSMS calls, and only on
 * request for calls a test case scripts explicitly (the official script then dictates them).
 *
 * Actions that are not CSMS-initiated or not part of OCPP 2.0.1 are NOT answered here: the
 * Station replies with CALLERROR NotSupported / NotImplemented, never with a made-up result.
 */
import { certificateHashData, isPemCertificate } from './cert.ts'
import {
  activeTransactionOn,
  findConnector,
  findEvse,
  findVariable,
  getVariableValue,
  valueViolatesCharacteristics,
  type ChargingProfile,
  type ConnectorStatus,
  type DeviceModelVariable,
  type IdToken,
  type StationModel,
  type VariableRef,
} from './model.ts'

type Json = Record<string, unknown>

/** What a follow-up may do. Implemented by Station; kept minimal so handlers stay testable. */
export interface StationOps {
  readonly model: StationModel
  send(action: string, payload: Json): Promise<Json>
  notifyConnectorStatus(evseId: number, connectorId: number, status: ConnectorStatus): Promise<void>
  now(): string
  /** Close the socket, reconnect and run the boot sequence (BootNotification + status of all connectors). */
  reboot(reason: string): Promise<void>
  /** PEM CSR for the station certificate; throws when the host cannot produce one. */
  createCsr(commonName: string): string
}

export interface HandlerOutcome {
  response: Json
  followUp?: (station: StationOps) => Promise<void>
}

export type Handler = (model: StationModel, request: Json) => HandlerOutcome

const reply = (response: Json, followUp?: HandlerOutcome['followUp']): HandlerOutcome => ({ response, followUp })
const info = (reasonCode: string, additionalInfo?: string) => ({ statusInfo: { reasonCode, ...(additionalInfo ? { additionalInfo } : {}) } })
const enabled = (model: StationModel, controller: string) => getVariableValue(model, controller, 'Enabled') !== 'false'

function connectorStatusFor(model: StationModel, evseId: number, connectorId: number): ConnectorStatus {
  const evse = findEvse(model, evseId)
  const connector = findConnector(model, evseId, connectorId)
  if (!evse || !connector) return 'Unavailable'
  if (connector.status === 'Occupied' || connector.status === 'Faulted') return connector.status
  if (!model.operative || !evse.operative || !connector.operative) return 'Unavailable'
  const reserved = [...model.reservations.values()].some((r) => r.evseId === undefined || r.evseId === evseId)
  return reserved && connector.status === 'Reserved' ? 'Reserved' : connector.status === 'Unavailable' ? 'Available' : connector.status
}

function reportEntry(entry: DeviceModelVariable): Json {
  return {
    component: entry.component,
    variable: entry.variable,
    variableAttribute: entry.attributes.map((attribute) => ({
      type: attribute.type,
      // WriteOnly values are never disclosed (B06.FR.09 / B07).
      ...(attribute.mutability !== 'WriteOnly' && attribute.value !== undefined ? { value: attribute.value } : {}),
      mutability: attribute.mutability,
      persistent: attribute.persistent ?? true,
      constant: attribute.constant ?? false,
    })),
    variableCharacteristics: entry.characteristics,
  }
}

async function sendReport(station: StationOps, requestId: number, entries: DeviceModelVariable[]): Promise<void> {
  const chunkSize = 25
  const chunks: DeviceModelVariable[][] = []
  for (let i = 0; i < entries.length; i += chunkSize) chunks.push(entries.slice(i, i + chunkSize))
  if (chunks.length === 0) chunks.push([])
  for (let seqNo = 0; seqNo < chunks.length; seqNo++) {
    await station.send('NotifyReport', {
      requestId,
      generatedAt: station.now(),
      seqNo,
      tbc: seqNo < chunks.length - 1,
      ...(chunks[seqNo].length ? { reportData: chunks[seqNo].map(reportEntry) } : {}),
    })
  }
}

function profileMatches(
  installed: { evseId: number; profile: ChargingProfile },
  criteria: { evseId?: number; chargingProfilePurpose?: string; stackLevel?: number; chargingProfileId?: number[] | number },
): boolean {
  if (criteria.evseId !== undefined && installed.evseId !== criteria.evseId) return false
  if (criteria.chargingProfilePurpose !== undefined && installed.profile.chargingProfilePurpose !== criteria.chargingProfilePurpose) return false
  if (criteria.stackLevel !== undefined && installed.profile.stackLevel !== criteria.stackLevel) return false
  if (criteria.chargingProfileId !== undefined) {
    const ids = Array.isArray(criteria.chargingProfileId) ? criteria.chargingProfileId : [criteria.chargingProfileId]
    if (!ids.includes(installed.profile.id)) return false
  }
  return true
}

const SUPPORTED_TRIGGERS = new Set([
  'BootNotification',
  'LogStatusNotification',
  'FirmwareStatusNotification',
  'Heartbeat',
  'MeterValues',
  'SignChargingStationCertificate',
  'StatusNotification',
  'TransactionEvent',
  'PublishFirmwareStatusNotification',
])

export function meterValue(model: StationModel, evseId: number, context: string, timestamp: string): Json {
  const energy = model.meterWh.get(evseId) ?? 0
  return {
    timestamp,
    sampledValue: [
      { value: energy, context, measurand: 'Energy.Active.Import.Register', unitOfMeasure: { unit: 'Wh' } },
    ],
  }
}

export const handlers201: Record<string, Handler> = {
  CancelReservation(model, request) {
    const id = request.reservationId as number
    const reservation = model.reservations.get(id)
    if (!reservation) return reply({ status: 'Rejected', ...info('UnknownReservation') })
    model.reservations.delete(id)
    const evses = reservation.evseId ? [reservation.evseId] : model.evses.map((evse) => evse.id)
    return reply({ status: 'Accepted' }, async (station) => {
      for (const evseId of evses) {
        for (const connector of findEvse(model, evseId)?.connectors ?? []) {
          if (connector.status === 'Reserved') await station.notifyConnectorStatus(evseId, connector.id, 'Available')
        }
      }
    })
  },

  CertificateSigned(model, request) {
    const chain = String(request.certificateChain ?? '')
    if (!isPemCertificate(chain)) return reply({ status: 'Rejected', ...info('InvalidCertificate') })
    const type = (request.certificateType as string | undefined) ?? 'ChargingStationCertificate'
    model.certificates = model.certificates.filter((c) => c.certificateType !== type)
    model.certificates.push({ certificateType: type, pem: chain, hashData: certificateHashData(chain) })
    return reply({ status: 'Accepted' })
  },

  ChangeAvailability(model, request) {
    const operative = request.operationalStatus === 'Operative'
    const target = request.evse as { id: number; connectorId?: number } | undefined
    const affected: Array<{ evseId: number; connectorId: number }> = []
    if (!target) {
      for (const evse of model.evses) for (const c of evse.connectors) affected.push({ evseId: evse.id, connectorId: c.id })
    } else {
      const evse = findEvse(model, target.id)
      if (!evse) return reply({ status: 'Rejected', ...info('UnknownEvse') })
      if (target.connectorId !== undefined) {
        if (!findConnector(model, target.id, target.connectorId)) return reply({ status: 'Rejected', ...info('UnknownConnector') })
        affected.push({ evseId: target.id, connectorId: target.connectorId })
      } else {
        for (const c of evse.connectors) affected.push({ evseId: evse.id, connectorId: c.id })
      }
    }
    const busy = !operative && affected.some(({ evseId }) => activeTransactionOn(model, evseId) !== undefined)
    // With an ongoing transaction the change takes effect when the transaction ends, hence
    // Scheduled (G03.FR.05 / G04.FR.06); it is applied by applyScheduledAvailability().
    if (busy) {
      model.scheduledAvailability.push({ evseId: target?.id, connectorId: target?.connectorId, operative })
      return reply({ status: 'Scheduled' })
    }
    setOperative(model, { evseId: target?.id, connectorId: target?.connectorId, operative })
    return reply({ status: 'Accepted' }, async (station) => {
      for (const { evseId, connectorId } of affected) {
        const connector = findConnector(model, evseId, connectorId)
        if (!connector || connector.status === 'Occupied' || connector.status === 'Faulted') continue
        const evse = findEvse(model, evseId)
        const next: ConnectorStatus = model.operative && evse?.operative && connector.operative ? 'Available' : 'Unavailable'
        if (next !== connector.status) await station.notifyConnectorStatus(evseId, connectorId, next)
      }
    })
  },

  ClearCache(model) {
    if (!enabled(model, 'AuthCacheCtrlr')) return reply({ status: 'Rejected', ...info('AuthCacheDisabled') })
    model.authCache.clear()
    return reply({ status: 'Accepted' })
  },

  ClearChargingProfile(model, request) {
    const criteria = (request.chargingProfileCriteria ?? {}) as { evseId?: number; chargingProfilePurpose?: string; stackLevel?: number }
    const before = model.chargingProfiles.length
    model.chargingProfiles = model.chargingProfiles.filter(
      (installed) =>
        !profileMatches(installed, {
          ...criteria,
          ...(request.chargingProfileId !== undefined ? { chargingProfileId: request.chargingProfileId as number } : {}),
        }),
    )
    return reply({ status: model.chargingProfiles.length < before ? 'Accepted' : 'Unknown' })
  },

  ClearDisplayMessage(model, request) {
    return reply({ status: model.displayMessages.delete(request.id as number) ? 'Accepted' : 'Unknown' })
  },

  ClearVariableMonitoring(model, request) {
    const ids = request.id as number[]
    return reply({
      clearMonitoringResult: ids.map((id) => ({ id, status: model.monitors.delete(id) ? 'Accepted' : 'NotFound' })),
    })
  },

  CostUpdated() {
    return reply({})
  },

  CustomerInformation(_model, request) {
    const identified = request.idToken !== undefined || request.customerCertificate !== undefined || request.customerIdentifier !== undefined
    if (!identified) return reply({ status: 'Invalid', ...info('MissingCustomerReference') })
    const requestId = request.requestId as number
    return reply({ status: 'Accepted' }, async (station) => {
      await station.send('NotifyCustomerInformation', {
        data: request.report ? 'No customer information stored.' : '',
        seqNo: 0,
        generatedAt: station.now(),
        requestId,
        tbc: false,
      })
    })
  },

  DataTransfer() {
    // This station implements no vendor extensions (P01.FR.05).
    return reply({ status: 'UnknownVendorId' })
  },

  DeleteCertificate(model, request) {
    const wanted = request.certificateHashData as { issuerNameHash: string; issuerKeyHash: string; serialNumber: string }
    const index = model.certificates.findIndex(
      (c) =>
        c.hashData.issuerNameHash.toLowerCase() === wanted.issuerNameHash.toLowerCase() &&
        c.hashData.issuerKeyHash.toLowerCase() === wanted.issuerKeyHash.toLowerCase() &&
        c.hashData.serialNumber.toLowerCase() === wanted.serialNumber.toLowerCase(),
    )
    if (index < 0) return reply({ status: 'NotFound' })
    // The station certificate itself cannot be deleted through OCPP (M04.FR.06).
    if (model.certificates[index].certificateType === 'ChargingStationCertificate') return reply({ status: 'Failed' })
    model.certificates.splice(index, 1)
    return reply({ status: 'Accepted' })
  },

  GetBaseReport(model, request) {
    const requestId = request.requestId as number
    const base = request.reportBase as string
    let entries = model.variables
    if (base === 'ConfigurationInventory') {
      entries = entries.filter((entry) => entry.attributes.some((a) => a.mutability !== 'ReadOnly'))
    } else if (base === 'SummaryInventory') {
      entries = entries.filter((entry) => ['Available', 'AvailabilityState', 'Problem', 'Tripped'].includes(entry.variable.name))
    }
    return reply({ status: 'Accepted' }, (station) => sendReport(station, requestId, entries))
  },

  GetChargingProfiles(model, request) {
    const criteria = request.chargingProfile as { chargingProfilePurpose?: string; stackLevel?: number; chargingProfileId?: number[]; chargingLimitSource?: string[] }
    const evseId = request.evseId as number | undefined
    const matches = model.chargingProfiles.filter(
      (installed) =>
        profileMatches(installed, { ...criteria, evseId }) &&
        (!criteria.chargingLimitSource || criteria.chargingLimitSource.includes(installed.source)),
    )
    if (matches.length === 0) return reply({ status: 'NoProfiles' })
    const requestId = request.requestId as number
    return reply({ status: 'Accepted' }, async (station) => {
      const byEvse = new Map<number, ChargingProfile[]>()
      for (const match of matches) byEvse.set(match.evseId, [...(byEvse.get(match.evseId) ?? []), match.profile])
      const groups = [...byEvse.entries()]
      for (let i = 0; i < groups.length; i++) {
        await station.send('ReportChargingProfiles', {
          requestId,
          chargingLimitSource: 'CSO',
          evseId: groups[i][0],
          chargingProfile: groups[i][1],
          tbc: i < groups.length - 1,
        })
      }
    })
  },

  GetCompositeSchedule(model, request) {
    const evseId = request.evseId as number
    if (evseId !== 0 && !findEvse(model, evseId)) return reply({ status: 'Rejected', ...info('UnknownEvse') })
    const unit = (request.chargingRateUnit as string | undefined) ?? 'A'
    const supported = (getVariableValue(model, 'SmartChargingCtrlr', 'RateUnit') ?? 'A,W').split(',')
    if (!supported.includes(unit)) return reply({ status: 'Rejected', ...info('UnsupportedRateUnit') })
    const hardLimit = unit === 'A' ? 32 : 22000
    const limits = model.chargingProfiles
      .filter((installed) => installed.evseId === evseId || installed.evseId === 0)
      .flatMap((installed) => installed.profile.chargingSchedule)
      .filter((schedule) => schedule.chargingRateUnit === unit)
      .map((schedule) => ((schedule.chargingSchedulePeriod as Array<{ limit: number }> | undefined)?.[0]?.limit ?? hardLimit))
    return reply({
      status: 'Accepted',
      schedule: {
        evseId,
        duration: request.duration as number,
        scheduleStart: new Date().toISOString(),
        chargingRateUnit: unit,
        chargingSchedulePeriod: [{ startPeriod: 0, limit: Math.min(hardLimit, ...limits) }],
      },
    })
  },

  GetDisplayMessages(model, request) {
    const ids = request.id as number[] | undefined
    const matches = [...model.displayMessages.values()].filter(
      (message) =>
        (!ids || ids.includes(message.id as number)) &&
        (!request.priority || message.priority === request.priority) &&
        (!request.state || message.state === request.state),
    )
    if (matches.length === 0) return reply({ status: 'Unknown' })
    const requestId = request.requestId as number
    return reply({ status: 'Accepted' }, async (station) => {
      await station.send('NotifyDisplayMessages', { requestId, messageInfo: matches, tbc: false })
    })
  },

  GetInstalledCertificateIds(model, request) {
    const types = request.certificateType as string[] | undefined
    // GetCertificateIdUseEnumType has no value for the station certificate itself.
    const matches = model.certificates.filter(
      (c) => c.certificateType !== 'ChargingStationCertificate' && (!types || types.includes(c.certificateType)),
    )
    if (matches.length === 0) return reply({ status: 'NotFound' })
    return reply({
      status: 'Accepted',
      certificateHashDataChain: matches.map((c) => ({ certificateType: c.certificateType, certificateHashData: c.hashData })),
    })
  },

  GetLocalListVersion(model) {
    // 0 means "no list installed" or "Local Authorization List not enabled" (D02.FR.02/03).
    return reply({ versionNumber: enabled(model, 'LocalAuthListCtrlr') ? model.localList.version : 0 })
  },

  GetLog(model, request) {
    const requestId = request.requestId as number
    const canceled = model.log.status === 'Uploading'
    model.log = { status: 'Uploading', requestId }
    const filename = `${model.identity.id}-${String(request.logType)}-${requestId}.log`
    return reply({ status: canceled ? 'AcceptedCanceled' : 'Accepted', filename }, async (station) => {
      await station.send('LogStatusNotification', { status: 'Uploading', requestId })
      model.log = { status: 'Idle', requestId }
      await station.send('LogStatusNotification', { status: 'Uploaded', requestId })
    })
  },

  GetMonitoringReport(model, request) {
    const requestId = request.requestId as number
    const wanted = request.componentVariable as VariableRef[] | undefined
    const matches = [...model.monitors.values()].filter(
      (monitor) =>
        !wanted ||
        wanted.some(
          (ref) =>
            ref.component.name.toLowerCase() === monitor.component.name.toLowerCase() &&
            (!ref.variable || ref.variable.name.toLowerCase() === monitor.variable.name.toLowerCase()),
        ),
    )
    if (matches.length === 0) return reply({ status: 'EmptyResultSet' })
    return reply({ status: 'Accepted' }, async (station) => {
      await station.send('NotifyMonitoringReport', {
        requestId,
        seqNo: 0,
        generatedAt: station.now(),
        tbc: false,
        monitor: matches.map((m) => ({
          component: m.component,
          variable: m.variable,
          variableMonitoring: [{ id: m.id, transaction: m.transaction, value: m.value, type: m.type, severity: m.severity }],
        })),
      })
    })
  },

  GetReport(model, request) {
    const requestId = request.requestId as number
    const wanted = request.componentVariable as Array<{ component: VariableRef['component']; variable?: VariableRef['variable'] }> | undefined
    const criteria = request.componentCriteria as string[] | undefined
    let entries = model.variables
    if (wanted) {
      entries = entries.filter((entry) =>
        wanted.some(
          (ref) =>
            ref.component.name.toLowerCase() === entry.component.name.toLowerCase() &&
            (ref.component.evse === undefined || ref.component.evse.id === entry.component.evse?.id) &&
            (!ref.variable || ref.variable.name.toLowerCase() === entry.variable.name.toLowerCase()),
        ),
      )
    }
    if (criteria) {
      // Component criteria select whole components by the value of their state variables.
      const names: Record<string, string> = { Active: 'Active', Available: 'Available', Enabled: 'Enabled', Problem: 'Problem' }
      const selected = new Set(
        model.variables
          .filter((entry) => criteria.some((c) => entry.variable.name === names[c] && entry.attributes[0]?.value === 'true'))
          .map((entry) => JSON.stringify(entry.component)),
      )
      entries = entries.filter((entry) => selected.has(JSON.stringify(entry.component)))
    }
    if (entries.length === 0) return reply({ status: 'EmptyResultSet' })
    return reply({ status: 'Accepted' }, (station) => sendReport(station, requestId, entries))
  },

  GetTransactionStatus(model, request) {
    const id = request.transactionId as string | undefined
    const queued = (transactionId?: string) =>
      model.offlineQueue.some(
        (message) =>
          message.action === 'TransactionEvent' &&
          (!transactionId || (message.payload.transactionInfo as { transactionId?: string } | undefined)?.transactionId === transactionId),
      )
    if (id === undefined) return reply({ messagesInQueue: queued() })
    const transaction = model.transactions.get(id)
    return reply({ ongoingIndicator: transaction !== undefined && !transaction.ended, messagesInQueue: queued(id) })
  },

  GetVariables(model, request) {
    const data = request.getVariableData as Array<VariableRef & { attributeType?: string }>
    return reply({
      getVariableResult: data.map((item) => {
        const base = {
          component: item.component,
          variable: item.variable,
          ...(item.attributeType ? { attributeType: item.attributeType } : {}),
        }
        const lookup = findVariable(model, item)
        if (lookup.found === 'none') return { ...base, attributeStatus: 'UnknownComponent' }
        if (lookup.found === 'component') return { ...base, attributeStatus: 'UnknownVariable' }
        const attribute = lookup.entry.attributes.find((a) => a.type === (item.attributeType ?? 'Actual'))
        if (!attribute) return { ...base, attributeStatus: 'NotSupportedAttributeType' }
        if (attribute.mutability === 'WriteOnly') return { ...base, attributeStatus: 'Rejected', attributeStatusInfo: { reasonCode: 'WriteOnly' } }
        const value = lookup.entry.variable.name === 'DateTime' ? new Date().toISOString() : (attribute.value ?? '')
        return { ...base, attributeStatus: 'Accepted', attributeValue: value }
      }),
    })
  },

  InstallCertificate(model, request) {
    const pem = request.certificate
    if (!isPemCertificate(pem)) return reply({ status: 'Rejected', ...info('InvalidCertificate') })
    const type = request.certificateType as string
    const hashData = certificateHashData(pem)
    const limit = Number(findVariableMax(model, 'SecurityCtrlr', 'CertificateEntries') ?? 32)
    if (model.certificates.length >= limit) return reply({ status: 'Failed', ...info('CertificateStoreFull') })
    model.certificates = model.certificates.filter((c) => JSON.stringify(c.hashData) !== JSON.stringify(hashData) || c.certificateType !== type)
    model.certificates.push({ certificateType: type, pem, hashData })
    return reply({ status: 'Accepted' })
  },

  PublishFirmware(model, request) {
    const requestId = request.requestId as number
    model.publishFirmware = { status: 'Downloading', requestId, checksum: request.checksum as string }
    return reply({ status: 'Accepted' }, async (station) => {
      for (const status of ['Downloading', 'Downloaded', 'ChecksumVerified']) {
        await station.send('PublishFirmwareStatusNotification', { status, requestId })
      }
      model.publishFirmware.status = 'Published'
      await station.send('PublishFirmwareStatusNotification', {
        status: 'Published',
        requestId,
        location: [`http://${model.identity.id}.local/firmware/${requestId}`],
      })
    })
  },

  RequestStartTransaction(model, request) {
    const evseId = request.evseId as number | undefined
    const remoteStartId = request.remoteStartId as number
    const evse = evseId !== undefined ? findEvse(model, evseId) : model.evses.find((candidate) => candidate.operative)
    if (!evse) return reply({ status: 'Rejected', ...info('UnknownEvse') })
    if (!model.operative || !evse.operative) return reply({ status: 'Rejected', ...info('Unavailable') })
    const transaction = activeTransactionOn(model, evse.id)
    // An EVSE whose transaction is already authorized cannot be started again (F01.FR.21..23).
    if (transaction?.idToken) return reply({ status: 'Rejected', ...info('TxInProgress') })
    const profile = request.chargingProfile as ChargingProfile | undefined
    if (profile && profile.chargingProfilePurpose !== 'TxProfile') return reply({ status: 'Rejected', ...info('InvalidProfile') })
    const idToken = request.idToken as IdToken
    if (transaction) {
      transaction.remoteStartId = remoteStartId
      transaction.idToken = idToken
      return reply({ status: 'Accepted', transactionId: transaction.id })
    }
    model.pendingRemoteStart = { evseId: evse.id, remoteStartId, idToken }
    return reply({ status: 'Accepted' })
  },

  RequestStopTransaction(model, request) {
    const transaction = model.transactions.get(request.transactionId as string)
    if (!transaction || transaction.ended) return reply({ status: 'Rejected', ...info('TxNotFound') })
    return reply({ status: 'Accepted' })
  },

  ReserveNow(model, request) {
    if (!enabled(model, 'ReservationCtrlr')) return reply({ status: 'Rejected', ...info('ReservationDisabled') })
    const evseId = request.evseId as number | undefined
    const candidates = evseId !== undefined ? [findEvse(model, evseId)] : model.evses
    if (candidates.some((evse) => !evse)) return reply({ status: 'Rejected', ...info('UnknownEvse') })
    const evses = candidates as NonNullable<(typeof candidates)[number]>[]
    const id = request.id as number
    const replaces = model.reservations.has(id)
    const statusOf = (evse: (typeof evses)[number]): string => {
      if (evse.connectors.some((c) => c.status === 'Faulted')) return 'Faulted'
      if (!model.operative || !evse.operative || evse.connectors.every((c) => !c.operative)) return 'Unavailable'
      if (evse.transactionId || evse.connectors.some((c) => c.status === 'Occupied')) return 'Occupied'
      if (!replaces && evse.connectors.some((c) => c.status === 'Reserved')) return 'Occupied'
      return 'Accepted'
    }
    const outcomes = evses.map(statusOf)
    const free = evses.filter((_, index) => outcomes[index] === 'Accepted')
    if (free.length === 0) return reply({ status: outcomes[0] })
    if (evseId === undefined && getVariableValue(model, 'ReservationCtrlr', 'NonEvseSpecific') !== 'true') {
      return reply({ status: 'Rejected', ...info('NonEvseSpecificUnsupported') })
    }
    model.reservations.set(id, {
      id,
      evseId,
      idToken: request.idToken as IdToken,
      groupIdToken: request.groupIdToken as IdToken | undefined,
      expiryDateTime: request.expiryDateTime as string,
      connectorType: request.connectorType as string | undefined,
    })
    return reply({ status: 'Accepted' }, async (station) => {
      if (evseId === undefined) return
      for (const connector of findEvse(model, evseId)?.connectors ?? []) {
        if (connector.status === 'Available') await station.notifyConnectorStatus(evseId, connector.id, 'Reserved')
      }
    })
  },

  Reset(model, request) {
    const evseId = request.evseId as number | undefined
    if (evseId !== undefined && !findEvse(model, evseId)) return reply({ status: 'Rejected', ...info('UnknownEvse') })
    const busy = evseId !== undefined ? activeTransactionOn(model, evseId) !== undefined : [...model.transactions.values()].some((t) => !t.ended)
    if (request.type === 'OnIdle' && busy) return reply({ status: 'Scheduled' })
    return reply({ status: 'Accepted' }, async (station) => {
      if (evseId === undefined) await station.reboot(request.type === 'Immediate' ? 'RemoteReset' : 'ScheduledReset')
    })
  },

  SendLocalList(model, request) {
    if (!enabled(model, 'LocalAuthListCtrlr')) return reply({ status: 'Failed', ...info('LocalAuthListDisabled') })
    const version = request.versionNumber as number
    const list = (request.localAuthorizationList ?? []) as Array<{ idToken: IdToken; idTokenInfo?: Json }>
    const key = (token: IdToken) => `${token.type}:${token.idToken.toLowerCase()}`
    if (version <= 0) return reply({ status: 'Failed', ...info('InvalidVersion') })
    if (request.updateType === 'Full') {
      model.localList.entries = new Map(list.filter((item) => item.idTokenInfo).map((item) => [key(item.idToken), item]))
    } else {
      if (version <= model.localList.version) return reply({ status: 'VersionMismatch' })
      for (const item of list) {
        if (item.idTokenInfo) model.localList.entries.set(key(item.idToken), item)
        else model.localList.entries.delete(key(item.idToken))
      }
    }
    model.localList.version = version
    return reply({ status: 'Accepted' })
  },

  SetChargingProfile(model, request) {
    if (!enabled(model, 'SmartChargingCtrlr')) return reply({ status: 'Rejected', ...info('SmartChargingDisabled') })
    const evseId = request.evseId as number
    const profile = request.chargingProfile as ChargingProfile
    if (evseId !== 0 && !findEvse(model, evseId)) return reply({ status: 'Rejected', ...info('UnknownEvse') })
    const maxStack = Number(getVariableValue(model, 'SmartChargingCtrlr', 'ProfileStackLevel') ?? 10)
    if (profile.stackLevel > maxStack) return reply({ status: 'Rejected', ...info('InvalidStackLevel') })
    if (profile.chargingProfilePurpose === 'ChargingStationMaxProfile' && evseId !== 0) {
      return reply({ status: 'Rejected', ...info('InvalidProfile', 'ChargingStationMaxProfile requires evseId 0') })
    }
    if (profile.chargingProfilePurpose === 'TxProfile') {
      if (evseId === 0) return reply({ status: 'Rejected', ...info('InvalidProfile', 'TxProfile requires an EVSE') })
      const transaction = profile.transactionId ? model.transactions.get(profile.transactionId) : undefined
      if (!transaction || transaction.ended || transaction.evseId !== evseId) return reply({ status: 'Rejected', ...info('TxNotFound') })
    }
    const units = (getVariableValue(model, 'SmartChargingCtrlr', 'RateUnit') ?? 'A,W').split(',')
    if (profile.chargingSchedule.some((schedule) => !units.includes(schedule.chargingRateUnit as string))) {
      return reply({ status: 'Rejected', ...info('UnsupportedRateUnit') })
    }
    model.chargingProfiles = model.chargingProfiles.filter(
      (installed) =>
        installed.profile.id !== profile.id &&
        !(installed.evseId === evseId && installed.profile.stackLevel === profile.stackLevel && installed.profile.chargingProfilePurpose === profile.chargingProfilePurpose),
    )
    model.chargingProfiles.push({ evseId, source: 'CSO', profile })
    return reply({ status: 'Accepted' })
  },

  SetDisplayMessage(model, request) {
    const message = request.message as Json
    const formats = (getVariableValue(model, 'DisplayMessageCtrlr', 'SupportedFormats') ?? '').split(',')
    const priorities = (getVariableValue(model, 'DisplayMessageCtrlr', 'SupportedPriorities') ?? '').split(',')
    if (!formats.includes(String((message.message as Json | undefined)?.format))) return reply({ status: 'NotSupportedMessageFormat' })
    if (!priorities.includes(String(message.priority))) return reply({ status: 'NotSupportedPriority' })
    if (message.transactionId !== undefined) {
      const transaction = model.transactions.get(message.transactionId as string)
      if (!transaction || transaction.ended) return reply({ status: 'UnknownTransaction' })
    }
    model.displayMessages.set(message.id as number, message)
    return reply({ status: 'Accepted' })
  },

  SetMonitoringBase(model, request) {
    if (!enabled(model, 'MonitoringCtrlr')) return reply({ status: 'NotSupported' })
    model.monitoring.base = request.monitoringBase as string
    // FactoryDefault and HardWiredOnly discard every custom monitor (N04.FR.02/04).
    if (request.monitoringBase !== 'All') model.monitors.clear()
    return reply({ status: 'Accepted' })
  },

  SetMonitoringLevel(model, request) {
    const severity = request.severity as number
    if (severity < 0 || severity > 9) return reply({ status: 'Rejected', ...info('SeverityOutOfRange') })
    model.monitoring.severityLevel = severity
    return reply({ status: 'Accepted' })
  },

  SetNetworkProfile(model, request) {
    const data = request.connectionData as Json
    const current = Number(getVariableValue(model, 'SecurityCtrlr', 'SecurityProfile') ?? 1)
    // A station never accepts a profile that would lower its security profile (B09.FR.04, A05).
    if (Number(data.securityProfile) < current) return reply({ status: 'Rejected', ...info('NoSecurityDowngrade') })
    model.networkProfiles.set(request.configurationSlot as number, data)
    return reply({ status: 'Accepted' })
  },

  SetVariableMonitoring(model, request) {
    const data = request.setMonitoringData as Array<VariableRef & { id?: number; type: string; value: number; severity: number; transaction?: boolean }>
    return reply({
      setMonitoringResult: data.map((item) => {
        const base = { type: item.type, severity: item.severity, component: item.component, variable: item.variable }
        const lookup = findVariable(model, item)
        if (lookup.found === 'none') return { ...base, status: 'UnknownComponent' }
        if (lookup.found === 'component') return { ...base, status: 'UnknownVariable' }
        const numeric = lookup.entry.characteristics.dataType === 'decimal' || lookup.entry.characteristics.dataType === 'integer'
        if (!numeric && item.type !== 'Delta') return { ...base, status: 'UnsupportedMonitorType' }
        if (item.id !== undefined && !model.monitors.has(item.id)) return { ...base, id: item.id, status: 'Rejected', statusInfo: { reasonCode: 'UnknownMonitorId' } }
        const duplicate = [...model.monitors.values()].find(
          (m) =>
            m.id !== item.id &&
            m.type === item.type &&
            m.severity === item.severity &&
            JSON.stringify(m.component) === JSON.stringify(item.component) &&
            JSON.stringify(m.variable) === JSON.stringify(item.variable),
        )
        if (duplicate) return { ...base, id: duplicate.id, status: 'Duplicate' }
        const id = item.id ?? model.monitoring.nextMonitorId++
        model.monitors.set(id, {
          id,
          component: item.component,
          variable: item.variable,
          type: item.type,
          value: item.value,
          severity: item.severity,
          transaction: item.transaction ?? false,
        })
        return { ...base, id, status: 'Accepted' }
      }),
    })
  },

  SetVariables(model, request) {
    const data = request.setVariableData as Array<VariableRef & { attributeType?: string; attributeValue: string }>
    return reply({
      setVariableResult: data.map((item) => {
        const base = {
          component: item.component,
          variable: item.variable,
          ...(item.attributeType ? { attributeType: item.attributeType } : {}),
        }
        const lookup = findVariable(model, item)
        if (lookup.found === 'none') return { ...base, attributeStatus: 'UnknownComponent' }
        if (lookup.found === 'component') return { ...base, attributeStatus: 'UnknownVariable' }
        const attribute = lookup.entry.attributes.find((a) => a.type === (item.attributeType ?? 'Actual'))
        if (!attribute) return { ...base, attributeStatus: 'NotSupportedAttributeType' }
        if (attribute.mutability === 'ReadOnly') return { ...base, attributeStatus: 'Rejected', attributeStatusInfo: { reasonCode: 'ReadOnly' } }
        if (valueViolatesCharacteristics(lookup.entry, item.attributeValue)) {
          return { ...base, attributeStatus: 'Rejected', attributeStatusInfo: { reasonCode: 'InvalidValue' } }
        }
        attribute.value = item.attributeValue
        if (lookup.entry.component.name === 'OCPPCommCtrlr' && lookup.entry.variable.name === 'HeartbeatInterval') {
          model.heartbeatIntervalS = Number(item.attributeValue)
        }
        return { ...base, attributeStatus: lookup.entry.rebootRequired ? 'RebootRequired' : 'Accepted' }
      }),
    })
  },

  TriggerMessage(model, request) {
    const requested = request.requestedMessage as string
    const evse = request.evse as { id: number; connectorId?: number } | undefined
    if (!SUPPORTED_TRIGGERS.has(requested)) return reply({ status: 'NotImplemented' })
    if (evse && (!findEvse(model, evse.id) || (evse.connectorId !== undefined && !findConnector(model, evse.id, evse.connectorId)))) {
      return reply({ status: 'Rejected', ...info('UnknownEvse') })
    }
    if (requested === 'TransactionEvent') {
      const ongoing = evse ? activeTransactionOn(model, evse.id) : [...model.transactions.values()].find((t) => !t.ended)
      if (!ongoing) return reply({ status: 'Rejected', ...info('NoTransaction') })
    }
    return reply({ status: 'Accepted' }, async (station) => {
      const evses = evse ? [findEvse(model, evse.id)].filter((e) => e !== undefined) : model.evses
      switch (requested) {
        case 'BootNotification':
          await station.send('BootNotification', {
            reason: 'Triggered',
            chargingStation: {
              model: model.identity.model,
              vendorName: model.identity.vendorName,
              serialNumber: model.identity.serialNumber,
              firmwareVersion: model.identity.firmwareVersion,
            },
          })
          break
        case 'Heartbeat':
          await station.send('Heartbeat', {})
          break
        case 'MeterValues':
          for (const target of evses) {
            await station.send('MeterValues', { evseId: target.id, meterValue: [meterValue(model, target.id, 'Trigger', station.now())] })
          }
          break
        case 'StatusNotification':
          for (const target of evses) {
            for (const connector of target.connectors) {
              if (evse?.connectorId !== undefined && connector.id !== evse.connectorId) continue
              await station.send('StatusNotification', {
                timestamp: station.now(),
                connectorStatus: connectorStatusFor(model, target.id, connector.id),
                evseId: target.id,
                connectorId: connector.id,
              })
            }
          }
          break
        case 'TransactionEvent':
          for (const target of evses) {
            const transaction = activeTransactionOn(model, target.id)
            if (!transaction) continue
            await station.send('TransactionEvent', {
              eventType: 'Updated',
              timestamp: station.now(),
              triggerReason: 'Trigger',
              seqNo: transaction.seqNo++,
              transactionInfo: { transactionId: transaction.id, chargingState: transaction.chargingState },
              evse: { id: transaction.evseId, connectorId: transaction.connectorId },
              meterValue: [meterValue(model, target.id, 'Trigger', station.now())],
            })
          }
          break
        case 'LogStatusNotification':
          await station.send('LogStatusNotification', {
            status: model.log.status,
            ...(model.log.status !== 'Idle' && model.log.requestId !== undefined ? { requestId: model.log.requestId } : {}),
          })
          break
        case 'FirmwareStatusNotification':
          await station.send('FirmwareStatusNotification', {
            status: model.firmware.status,
            ...(model.firmware.status !== 'Idle' && model.firmware.requestId !== undefined ? { requestId: model.firmware.requestId } : {}),
          })
          break
        case 'PublishFirmwareStatusNotification':
          await station.send('PublishFirmwareStatusNotification', {
            status: model.publishFirmware.status,
            ...(model.publishFirmware.status !== 'Idle' && model.publishFirmware.requestId !== undefined ? { requestId: model.publishFirmware.requestId } : {}),
          })
          break
        case 'SignChargingStationCertificate':
          await station.send('SignCertificate', {
            csr: station.createCsr(model.identity.serialNumber),
            certificateType: 'ChargingStationCertificate',
          })
          break
      }
    })
  },

  UnlockConnector(model, request) {
    const evseId = request.evseId as number
    const connectorId = request.connectorId as number
    if (!findConnector(model, evseId, connectorId)) return reply({ status: 'UnknownConnector' })
    const transaction = activeTransactionOn(model, evseId)
    if (transaction?.idToken && transaction.connectorId === connectorId) return reply({ status: 'OngoingAuthorizedTransaction' })
    return reply({ status: 'Unlocked' })
  },

  UnpublishFirmware(model, request) {
    const published = model.publishFirmware
    if (published.status === 'Idle' || published.checksum !== request.checksum) return reply({ status: 'NoFirmware' })
    if (published.status === 'Downloading') return reply({ status: 'DownloadOngoing' })
    model.publishFirmware = { status: 'Idle' }
    return reply({ status: 'Unpublished' })
  },

  UpdateFirmware(model, request) {
    const requestId = request.requestId as number
    const firmware = request.firmware as Json
    if (firmware.signingCertificate !== undefined && !isPemCertificate(firmware.signingCertificate)) {
      return reply({ status: 'InvalidCertificate' })
    }
    const canceled = !['Idle', 'Installed'].includes(model.firmware.status)
    model.firmware = { status: 'Downloading', requestId }
    return reply({ status: canceled ? 'AcceptedCanceled' : 'Accepted' }, async (station) => {
      const signed = firmware.signature !== undefined
      for (const status of ['Downloading', 'Downloaded', ...(signed ? ['SignatureVerified'] : []), 'Installing', 'Installed']) {
        model.firmware.status = status
        await station.send('FirmwareStatusNotification', { status, requestId })
      }
    })
  },
}

function setOperative(model: StationModel, change: { evseId?: number; connectorId?: number; operative: boolean }): void {
  if (change.evseId === undefined) model.operative = change.operative
  else if (change.connectorId === undefined) {
    const evse = findEvse(model, change.evseId)
    if (evse) evse.operative = change.operative
  } else {
    const connector = findConnector(model, change.evseId, change.connectorId)
    if (connector) connector.operative = change.operative
  }
}

/** Applies ChangeAvailability requests that were answered Scheduled, once no transaction blocks them. */
export function applyScheduledAvailability(model: StationModel): boolean {
  const stillBusy = (evseId?: number) =>
    evseId === undefined ? model.evses.some((evse) => evse.transactionId !== undefined) : activeTransactionOn(model, evseId) !== undefined
  const ready = model.scheduledAvailability.filter((change) => !stillBusy(change.evseId))
  model.scheduledAvailability = model.scheduledAvailability.filter((change) => stillBusy(change.evseId))
  for (const change of ready) setOperative(model, change)
  return ready.length > 0
}

function findVariableMax(model: StationModel, component: string, name: string): number | undefined {
  const lookup = findVariable(model, { component: { name: component }, variable: { name } })
  return lookup.found === 'variable' ? lookup.entry.characteristics.maxLimit : undefined
}

/** Actions a 2.0.1 CSMS may send to a station. Anything else is answered with a CALLERROR. */
export const CSMS_INITIATED_201: readonly string[] = Object.keys(handlers201)
