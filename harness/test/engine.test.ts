/**
 * Unit tests of the station engine itself. No CSMS needed: `node --test test/*.test.ts`.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { encodeCall, encodeError, encodeResult, FrameError, parseFrame } from '../src/ocppj/frame.ts'
import { schemasFor } from '../src/schema/validator.ts'
import { certificateHashData, isPemCertificate } from '../src/station/cert.ts'
import { applyScheduledAvailability, CSMS_INITIATED_201, handlers201 } from '../src/station/handlers201.ts'
import { createStationModel, findVariable, getVariableValue } from '../src/station/model.ts'

type Json = Record<string, unknown>
const schemas = schemasFor('2.0.1')
const now = () => new Date().toISOString()

test('OCPP-J framing round-trips CALL, CALLRESULT and CALLERROR', () => {
  assert.deepEqual(parseFrame(encodeCall('1', 'Heartbeat', {})), { type: 2, id: '1', action: 'Heartbeat', payload: {} })
  assert.deepEqual(parseFrame(encodeResult('1', { a: 1 })), { type: 3, id: '1', payload: { a: 1 } })
  assert.deepEqual(parseFrame(encodeError('1', 'NotImplemented', 'x')), {
    type: 4,
    id: '1',
    errorCode: 'NotImplemented',
    errorDescription: 'x',
    errorDetails: {},
  })
})

test('malformed frames raise the RPC error a station must answer with', () => {
  const codeOf = (raw: string) => {
    try {
      parseFrame(raw)
    } catch (error) {
      return (error as FrameError).code
    }
    return 'no error'
  }
  assert.equal(codeOf('not json'), 'RpcFrameworkError')
  assert.equal(codeOf('{"a":1}'), 'RpcFrameworkError')
  assert.equal(codeOf('[2,"1","Heartbeat"]'), 'RpcFrameworkError')
  assert.equal(codeOf('[2,"1","Heartbeat",[]]'), 'RpcFrameworkError')
  assert.equal(codeOf('[9,"1",{}]'), 'MessageTypeNotSupported')
  assert.equal(codeOf(`[2,"${'x'.repeat(37)}","Heartbeat",{}]`), 'RpcFrameworkError')
})

test('schema registry knows all 64 OCPP 2.0.1 actions and validates strictly', () => {
  assert.equal(schemas.listActions().length, 64)
  assert.equal(schemas.hasAction('BootNotification'), true)
  assert.equal(schemas.hasAction('SetDefaultTariff'), false, '2.1-only action must be unknown in 2.0.1')
  const boot = { reason: 'PowerUp', chargingStation: { model: 'm', vendorName: 'v' } }
  assert.equal(schemas.validate('BootNotification', 'Request', boot).ok, true)
  const missing = schemas.validate('BootNotification', 'Request', { reason: 'PowerUp' })
  assert.equal(missing.ok, false)
  assert.equal(missing.violations[0].keyword, 'required')
  assert.equal(schemas.validate('BootNotification', 'Request', { ...boot, extra: 1 }).violations[0].keyword, 'additionalProperties')
  assert.equal(schemas.validate('BootNotification', 'Request', { ...boot, reason: 'Nope' }).violations[0].keyword, 'enum')
  // RFC 3339 date-time is enforced.
  assert.equal(schemas.validate('BootNotification', 'Response', { currentTime: now(), interval: 60, status: 'Accepted' }).ok, true)
  assert.equal(schemas.validate('BootNotification', 'Response', { currentTime: '27/11/2026', interval: 60, status: 'Accepted' }).ok, false)
  assert.equal(schemas.validate('Authorize', 'Response', { idTokenInfo: { status: 'Blocked' } }).ok, true)
})

/** One minimal, schema-valid request per CSMS-initiated action. */
const SAMPLE_REQUESTS: Record<string, Json> = {
  CancelReservation: { reservationId: 1 },
  CertificateSigned: { certificateChain: 'not a certificate' },
  ChangeAvailability: { operationalStatus: 'Inoperative' },
  ClearCache: {},
  ClearChargingProfile: {},
  ClearDisplayMessage: { id: 1 },
  ClearVariableMonitoring: { id: [1] },
  CostUpdated: { totalCost: 1.5, transactionId: 't' },
  CustomerInformation: { requestId: 1, report: true, clear: false, customerIdentifier: 'x' },
  DataTransfer: { vendorId: 'x' },
  DeleteCertificate: { certificateHashData: { hashAlgorithm: 'SHA256', issuerNameHash: 'a', issuerKeyHash: 'b', serialNumber: 'c' } },
  GetBaseReport: { requestId: 1, reportBase: 'FullInventory' },
  GetChargingProfiles: { requestId: 1, chargingProfile: {} },
  GetCompositeSchedule: { duration: 60, evseId: 1 },
  GetDisplayMessages: { requestId: 1 },
  GetInstalledCertificateIds: {},
  GetLocalListVersion: {},
  GetLog: { logType: 'DiagnosticsLog', requestId: 1, log: { remoteLocation: 'https://example.test/up' } },
  GetMonitoringReport: { requestId: 1 },
  GetReport: { requestId: 1 },
  GetTransactionStatus: {},
  GetVariables: { getVariableData: [{ component: { name: 'OCPPCommCtrlr' }, variable: { name: 'OfflineThreshold' } }] },
  InstallCertificate: { certificateType: 'CSMSRootCertificate', certificate: 'not a certificate' },
  PublishFirmware: { location: 'https://example.test/fw', checksum: '0123456789abcdef0123456789abcdef', requestId: 1 },
  RequestStartTransaction: { idToken: { idToken: 'A', type: 'ISO14443' }, remoteStartId: 1, evseId: 1 },
  RequestStopTransaction: { transactionId: 'nope' },
  ReserveNow: { id: 1, expiryDateTime: now(), idToken: { idToken: 'A', type: 'ISO14443' }, evseId: 1 },
  Reset: { type: 'OnIdle' },
  SendLocalList: { versionNumber: 1, updateType: 'Full' },
  SetChargingProfile: {
    evseId: 1,
    chargingProfile: {
      id: 1,
      stackLevel: 0,
      chargingProfilePurpose: 'TxDefaultProfile',
      chargingProfileKind: 'Absolute',
      chargingSchedule: [{ id: 1, chargingRateUnit: 'A', chargingSchedulePeriod: [{ startPeriod: 0, limit: 16 }] }],
    },
  },
  SetDisplayMessage: { message: { id: 1, priority: 'NormalCycle', message: { format: 'UTF8', content: 'hola' } } },
  SetMonitoringBase: { monitoringBase: 'All' },
  SetMonitoringLevel: { severity: 5 },
  SetNetworkProfile: {
    configurationSlot: 1,
    connectionData: { ocppVersion: 'OCPP20', ocppTransport: 'JSON', ocppCsmsUrl: 'wss://x.test', messageTimeout: 30, securityProfile: 2, ocppInterface: 'Wired0' },
  },
  SetVariableMonitoring: {
    setMonitoringData: [{ value: 1, type: 'UpperThreshold', severity: 5, component: { name: 'EVSE', evse: { id: 1 } }, variable: { name: 'Power' } }],
  },
  SetVariables: { setVariableData: [{ attributeValue: '90', component: { name: 'OCPPCommCtrlr' }, variable: { name: 'OfflineThreshold' } }] },
  TriggerMessage: { requestedMessage: 'Heartbeat' },
  UnlockConnector: { evseId: 1, connectorId: 1 },
  UnpublishFirmware: { checksum: '0123456789abcdef0123456789abcdef' },
  UpdateFirmware: { requestId: 1, firmware: { location: 'https://example.test/fw', retrieveDateTime: now() } },
}

test('every CSMS-initiated 2.0.1 action has a default handler whose answer is schema-valid', () => {
  // The 2.0.1 actions a CSMS may initiate, per Part 2 (messages with the CSMS as sender).
  assert.equal(CSMS_INITIATED_201.length, 40)
  assert.deepEqual([...CSMS_INITIATED_201].sort(), Object.keys(SAMPLE_REQUESTS).sort())
  for (const action of CSMS_INITIATED_201) {
    const request = SAMPLE_REQUESTS[action]
    const requestCheck = schemas.validate(action, 'Request', request)
    assert.equal(requestCheck.ok, true, `${action} sample request: ${JSON.stringify(requestCheck.violations)}`)
    const outcome = handlers201[action](createStationModel({ id: 'UNIT-1' }), request)
    const check = schemas.validate(action, 'Response', outcome.response)
    assert.equal(check.ok, true, `${action}Response ${JSON.stringify(outcome.response)}: ${JSON.stringify(check.violations)}`)
  }
})

test('GetVariables distinguishes unknown component, unknown variable, attribute type and write-only', () => {
  const model = createStationModel({ id: 'UNIT-2' })
  const ask = (component: string, variable: string, attributeType?: string) =>
    (handlers201.GetVariables(model, {
      getVariableData: [{ component: { name: component }, variable: { name: variable }, ...(attributeType ? { attributeType } : {}) }],
    }).response.getVariableResult as Json[])[0]
  assert.equal(ask('OCPPCommCtrlr', 'OfflineThreshold').attributeStatus, 'Accepted')
  assert.equal(ask('OCPPCommCtrlr', 'OfflineThreshold').attributeValue, '60')
  assert.equal(ask('ocppcommctrlr', 'offlinethreshold').attributeStatus, 'Accepted', 'names are case-insensitive')
  assert.equal(ask('NoSuchCtrlr', 'X').attributeStatus, 'UnknownComponent')
  assert.equal(ask('OCPPCommCtrlr', 'NoSuchVariable').attributeStatus, 'UnknownVariable')
  assert.equal(ask('OCPPCommCtrlr', 'OfflineThreshold', 'MaxSet').attributeStatus, 'NotSupportedAttributeType')
  const password = ask('SecurityCtrlr', 'BasicAuthPassword')
  assert.equal(password.attributeStatus, 'Rejected')
  assert.equal(password.attributeValue, undefined, 'a write-only value is never disclosed')
})

test('SetVariables enforces mutability and value constraints and persists accepted values', () => {
  const model = createStationModel({ id: 'UNIT-3' })
  const set = (component: string, variable: string, value: string) =>
    (handlers201.SetVariables(model, {
      setVariableData: [{ attributeValue: value, component: { name: component }, variable: { name: variable } }],
    }).response.setVariableResult as Json[])[0].attributeStatus
  assert.equal(set('OCPPCommCtrlr', 'OfflineThreshold', '120'), 'Accepted')
  assert.equal(getVariableValue(model, 'OCPPCommCtrlr', 'OfflineThreshold'), '120')
  assert.equal(set('OCPPCommCtrlr', 'OfflineThreshold', 'abc'), 'Rejected')
  assert.equal(set('SecurityCtrlr', 'Identity', 'other'), 'Rejected', 'read-only')
  assert.equal(set('TxCtrlr', 'TxStartPoint', 'Banana'), 'Rejected', 'not in valuesList')
  assert.equal(set('TxCtrlr', 'TxStartPoint', 'PowerPathClosed'), 'Accepted')
  assert.equal(set('NoSuchCtrlr', 'X', '1'), 'UnknownComponent')
  assert.equal(set('AuthCtrlr', 'Nope', '1'), 'UnknownVariable')
  assert.equal(set('SecurityCtrlr', 'BasicAuthPassword', 'a-new-password-0123'), 'Accepted', 'write-only can be written')
})

test('device model starts with the Part 6 general pre-conditions for CSMS test cases', () => {
  const model = createStationModel({ id: 'UNIT-4' })
  assert.equal(getVariableValue(model, 'TxCtrlr', 'TxStartPoint'), 'EVConnected,Authorized')
  assert.equal(getVariableValue(model, 'TxCtrlr', 'TxStopPoint'), 'EVConnected')
  assert.equal(getVariableValue(model, 'AuthCtrlr', 'Enabled'), 'true')
  assert.equal(getVariableValue(model, 'AuthCtrlr', 'AuthorizeRemoteStart'), 'false')
  assert.equal(getVariableValue(model, 'SecurityCtrlr', 'AdditionalRootCertificateCheck'), 'false')
  assert.equal(getVariableValue(model, 'ChargingStation', 'AllowNewSessionsPendingFirmwareUpdate'), 'false')
  assert.equal(getVariableValue(model, 'AlignedDataCtrlr', 'SendDuringIdle'), 'false')
  assert.equal(findVariable(model, { component: { name: 'Connector', evse: { id: 1, connectorId: 1 } }, variable: { name: 'AvailabilityState' } }).found, 'variable')
})

test('state-dependent answers: Scheduled with a transaction, list versions, reservations, unlock', () => {
  const model = createStationModel({ id: 'UNIT-5', evses: 2 })
  // No transaction: immediate.
  assert.equal(handlers201.Reset(model, { type: 'OnIdle' }).response.status, 'Accepted')
  assert.equal(handlers201.Reset(model, { type: 'OnIdle', evseId: 9 }).response.status, 'Rejected')
  // Ongoing authorized transaction on EVSE 1.
  model.transactions.set('tx-1', {
    id: 'tx-1', evseId: 1, connectorId: 1, seqNo: 3, chargingState: 'Charging', idToken: { idToken: 'A', type: 'ISO14443' },
    started: true, ended: false, meterStartWh: 0, meterWh: 0, startedAt: now(),
  })
  model.evses[0].transactionId = 'tx-1'
  model.evses[0].connectors[0].status = 'Occupied'
  assert.equal(handlers201.Reset(model, { type: 'OnIdle' }).response.status, 'Scheduled')
  assert.equal(handlers201.Reset(model, { type: 'Immediate' }).response.status, 'Accepted')
  assert.equal(handlers201.ChangeAvailability(model, { operationalStatus: 'Inoperative', evse: { id: 1 } }).response.status, 'Scheduled')
  assert.equal(model.evses[0].operative, true, 'a scheduled change does not take effect while the transaction is ongoing')
  assert.equal(handlers201.ChangeAvailability(model, { operationalStatus: 'Inoperative', evse: { id: 2 } }).response.status, 'Accepted')
  assert.equal(handlers201.ChangeAvailability(model, { operationalStatus: 'Inoperative', evse: { id: 7 } }).response.status, 'Rejected')
  assert.equal(handlers201.UnlockConnector(model, { evseId: 1, connectorId: 1 }).response.status, 'OngoingAuthorizedTransaction')
  assert.equal(handlers201.UnlockConnector(model, { evseId: 1, connectorId: 5 }).response.status, 'UnknownConnector')
  assert.deepEqual(handlers201.GetTransactionStatus(model, { transactionId: 'tx-1' }).response, { ongoingIndicator: true, messagesInQueue: false })
  assert.deepEqual(handlers201.GetTransactionStatus(model, { transactionId: 'unknown' }).response, { ongoingIndicator: false, messagesInQueue: false })
  assert.equal(handlers201.RequestStopTransaction(model, { transactionId: 'tx-1' }).response.status, 'Accepted')
  assert.equal(handlers201.RequestStartTransaction(model, { idToken: { idToken: 'B', type: 'ISO14443' }, remoteStartId: 5, evseId: 1 }).response.status, 'Rejected')
  const reserve = (evseId: number) => handlers201.ReserveNow(model, { id: evseId, expiryDateTime: now(), idToken: { idToken: 'A', type: 'ISO14443' }, evseId }).response.status
  assert.equal(reserve(1), 'Occupied')
  // EVSE 2 was made Inoperative above.
  assert.equal(reserve(2), 'Unavailable')
  // Local list: differential updates must increase the version.
  assert.equal(handlers201.SendLocalList(model, { versionNumber: 5, updateType: 'Full', localAuthorizationList: [{ idToken: { idToken: 'A', type: 'ISO14443' }, idTokenInfo: { status: 'Accepted' } }] }).response.status, 'Accepted')
  assert.equal(handlers201.GetLocalListVersion(model, {}).response.versionNumber, 5)
  assert.equal(handlers201.SendLocalList(model, { versionNumber: 5, updateType: 'Differential' }).response.status, 'VersionMismatch')
  assert.equal(handlers201.SendLocalList(model, { versionNumber: 6, updateType: 'Differential', localAuthorizationList: [{ idToken: { idToken: 'A', type: 'ISO14443' } }] }).response.status, 'Accepted')
  assert.equal(model.localList.entries.size, 0)
  // TxProfile needs the ongoing transaction of that EVSE.
  const profile = (transactionId?: string) => ({
    evseId: 1,
    chargingProfile: {
      id: 9, stackLevel: 0, chargingProfilePurpose: 'TxProfile', chargingProfileKind: 'Absolute', ...(transactionId ? { transactionId } : {}),
      chargingSchedule: [{ id: 1, chargingRateUnit: 'A', chargingSchedulePeriod: [{ startPeriod: 0, limit: 10 }] }],
    },
  })
  assert.equal(handlers201.SetChargingProfile(model, profile('nope')).response.status, 'Rejected')
  assert.equal(handlers201.SetChargingProfile(model, profile('tx-1')).response.status, 'Accepted')
  assert.equal(handlers201.GetChargingProfiles(model, { requestId: 1, evseId: 1, chargingProfile: { chargingProfilePurpose: 'TxProfile' } }).response.status, 'Accepted')
  assert.equal(handlers201.ClearChargingProfile(model, { chargingProfileId: 9 }).response.status, 'Accepted')
  assert.equal(handlers201.ClearChargingProfile(model, { chargingProfileId: 9 }).response.status, 'Unknown')
  // The scheduled ChangeAvailability applies once the transaction is over.
  model.transactions.get('tx-1')!.ended = true
  model.evses[0].transactionId = undefined
  assert.equal(applyScheduledAvailability(model), true)
  assert.equal(model.evses[0].operative, false)
  // A station never lowers its security profile.
  const network = (securityProfile: number) =>
    handlers201.SetNetworkProfile(model, { configurationSlot: 1, connectionData: { ...(SAMPLE_REQUESTS.SetNetworkProfile.connectionData as Json), securityProfile } }).response.status
  assert.equal(network(1), 'Rejected')
  assert.equal(network(3), 'Accepted')
})

test('CertificateHashData follows RFC 6960 CertID and certificates can be installed, listed and deleted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-cert-'))
  try {
    const certPath = join(dir, 'root.pem')
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=Unit Root/O=Harness',
      '-keyout', join(dir, 'root.key'), '-out', certPath], { stdio: 'ignore' })
    const pem = readFileSync(certPath, 'utf8')
    assert.equal(isPemCertificate(pem), true)
    assert.equal(isPemCertificate('-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----'), false)
    const hash = certificateHashData(pem)
    const serial = execFileSync('openssl', ['x509', '-in', certPath, '-noout', '-serial'], { encoding: 'utf8' }).trim().split('=')[1]
    assert.equal(hash.serialNumber.toLowerCase(), serial.toLowerCase().replace(/^0+/, ''))
    // RSA-2048 SubjectPublicKeyInfo: 24 octets of headers precede the BIT STRING contents.
    const spki = execFileSync('openssl', ['x509', '-in', certPath, '-noout', '-pubkey'], { encoding: 'utf8' })
    const der = Buffer.from(spki.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), 'base64')
    assert.equal(hash.issuerKeyHash, createHash('sha256').update(der.subarray(24)).digest('hex'))
    assert.match(hash.issuerNameHash, /^[0-9a-f]{64}$/)

    const model = createStationModel({ id: 'UNIT-6' })
    assert.equal(handlers201.InstallCertificate(model, { certificateType: 'CSMSRootCertificate', certificate: pem }).response.status, 'Accepted')
    const listed = handlers201.GetInstalledCertificateIds(model, { certificateType: ['CSMSRootCertificate'] }).response
    assert.equal(listed.status, 'Accepted')
    assert.deepEqual((listed.certificateHashDataChain as Json[])[0].certificateHashData, hash)
    assert.equal(handlers201.GetInstalledCertificateIds(model, { certificateType: ['V2GRootCertificate'] }).response.status, 'NotFound')
    assert.equal(handlers201.DeleteCertificate(model, { certificateHashData: hash }).response.status, 'Accepted')
    assert.equal(handlers201.DeleteCertificate(model, { certificateHashData: hash }).response.status, 'NotFound')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
