/**
 * OCPP 1.6 operator actions of the CSMS adapter (src/csms/referenceCsms.ts): what the harness asks the
 * product's REST API for, with a stubbed REST transport. No backend needed.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ReferenceCsms, OperatorApi, type ProvisionedStation, type RestResponse } from '../src/csms/referenceCsms.ts'
import { BlockedError } from '../src/dsl/verdict.ts'
import { ExchangeLog } from '../src/station/exchange.ts'

type Json = Record<string, unknown>

function operator(answer: (body: Json) => RestResponse = () => ({ status: 202, ok: true, body: { message_id: 'm-1' } })): { api: OperatorApi; sent: Array<{ method: string; path: string; body: Json }> } {
  const sent: Array<{ method: string; path: string; body: Json }> = []
  const csms = Object.create(ReferenceCsms.prototype) as ReferenceCsms
  csms.rest = async (_operator, method, path, body) => {
    sent.push({ method, path, body: body as Json })
    return answer(body as Json)
  }
  const station = { chargerId: 'c-1', identity: 'CP16', operator: {} } as unknown as ProvisionedStation
  return { api: new OperatorApi(csms, station, new ExchangeLog()), sent }
}

test('reset: OCPP 1.6 types Hard and Soft go to the command endpoint as given', async () => {
  const { api, sent } = operator()
  await api.reset('Hard')
  await api.reset('Soft')
  assert.deepEqual(sent.map((call) => [call.method, call.path, call.body]), [
    ['POST', '/api/v1/ocpp/c-1/command', { command: 'reset', type: 'Hard' }],
    ['POST', '/api/v1/ocpp/c-1/command', { command: 'reset', type: 'Soft' }],
  ])
})

test('changeConfiguration: OCPP 1.6 key and value, without a 2.x component', async () => {
  const { api, sent } = operator()
  const queued = await api.changeConfiguration('MeterValueSampleInterval', '60')
  assert.equal(queued.messageId, 'm-1')
  assert.deepEqual(sent[0].body, { command: 'change_configuration', key: 'MeterValueSampleInterval', value: '60' })
})

test('getConfiguration without keys: the product\'s get_configuration command without keys (GetConfiguration.req without key)', async () => {
  const { api, sent } = operator()
  const queued = await api.getConfiguration()
  assert.equal(queued.messageId, 'm-1')
  assert.deepEqual(sent[0], { method: 'POST', path: '/api/v1/ocpp/c-1/command', body: { command: 'get_configuration' } })
  assert.deepEqual([...api.passthrough], [])
})

test('getConfiguration with keys: the get_configuration command names the keys; the CSMS builds the request (no PASS-THROUGH)', async () => {
  const { api, sent } = operator()
  await api.getConfiguration(['SupportedFeatureProfiles'])
  assert.deepEqual(sent[0].body, { command: 'get_configuration', keys: ['SupportedFeatureProfiles'] })
  assert.deepEqual([...api.passthrough], [])
})

test('getConfiguration is BLOCKED when the product has no get_configuration command', async () => {
  const { api } = operator(() => ({ status: 422, ok: false, body: 'Failed to deserialize the JSON body into the target type: unknown variant `get_configuration`, expected one of `reset`' }))
  await assert.rejects(api.getConfiguration(['SupportedFeatureProfiles']), (error) => error instanceof BlockedError)
})

test('getDiagnostics: OCPP 1.6 GetDiagnostics.req through the get_diagnostics command with the upload location', async () => {
  const { api, sent } = operator()
  await api.getDiagnostics('https://logs.example.test/upload')
  assert.deepEqual(sent[0], { method: 'POST', path: '/api/v1/ocpp/c-1/command', body: { command: 'get_diagnostics', location: 'https://logs.example.test/upload' } })
})

test('Local Authorization List: version, Full list and a Differential addition through the local-auth endpoints', async () => {
  const { api, sent } = operator(() => ({ status: 200, ok: true, body: { version: 3 } }))
  const version = await api.localListVersion()
  assert.equal(version.status, 200)
  await api.sendLocalListFull([{ idTag: 'TAG1' }])
  await api.addLocalListEntry('TAG2')
  assert.deepEqual(sent.map((call) => [call.method, call.path, call.body]), [
    ['GET', '/api/v1/local-auth/c-1/version', undefined],
    ['POST', '/api/v1/local-auth/c-1/list', { entries: [{ id_token: 'TAG1', status: 'Accepted' }] }],
    ['POST', '/api/v1/local-auth/c-1/add', { id_token: 'TAG2' }],
  ])
})

test('Local Authorization List calls answer the REST outcome (the station decides it); a missing endpoint is BLOCKED', async () => {
  const refused = operator(() => ({ status: 400, ok: false, body: { error: { code: 'LOCAL_AUTH_NOT_SUPPORTED' } } }))
  assert.equal((await refused.api.sendLocalListFull([])).status, 400)
  const missing = operator(() => ({ status: 404, ok: false, body: {} }))
  await assert.rejects(missing.api.localListVersion(), (error) => error instanceof BlockedError)
})

test('installCertificate: OCPP 1.6 CentralSystemRootCertificate is enrolled as a ChargingStation trust anchor first', async () => {
  const { api, sent } = operator(() => ({ status: 202, ok: true, body: { id: 'op-1' } }))
  await api.installCertificate('CentralSystemRootCertificate', 'PEM')
  assert.deepEqual(sent[0], { method: 'POST', path: '/api/v1/protocol-security/c-1/trust-anchors', body: { purpose: 'ChargingStation', certificate_pem: 'PEM' } })
  assert.equal(sent[1].path, '/api/v1/protocol-security/c-1/certificate-operations')
  assert.equal(sent[1].body.action, 'InstallCertificate')
  assert.deepEqual(sent[1].body.payload, { certificateType: 'CentralSystemRootCertificate', certificate: 'PEM' })
})

test('certificate operations: GetInstalledCertificateIds and the 1.6 ExtendedTriggerMessage(SignChargePointCertificate) go to the certificate-operations endpoint', async () => {
  const { api, sent } = operator(() => ({ status: 202, ok: true, body: { id: 'op-2' } }))
  const query = await api.certificateOperation('GetInstalledCertificateIds', { certificateType: 'CentralSystemRootCertificate' })
  assert.equal(query.messageId, 'op-2')
  await api.extendedTriggerMessage('SignChargePointCertificate')
  assert.deepEqual(sent.map((call) => [call.path, call.body.action, call.body.transport, call.body.payload]), [
    ['/api/v1/protocol-security/c-1/certificate-operations', 'GetInstalledCertificateIds', 'native', { certificateType: 'CentralSystemRootCertificate' }],
    ['/api/v1/protocol-security/c-1/certificate-operations', 'TriggerMessage', 'native', { requestedMessage: 'SignChargePointCertificate' }],
  ])
})

test('setBasicAuthPassword without a password lets the CSMS generate it (OCPP 1.6: ChangeConfiguration AuthorizationKey)', async () => {
  const { api, sent } = operator()
  await api.setBasicAuthPassword()
  assert.deepEqual(sent[0].body, { command: 'set_basic_auth_password' })
})

test('remoteStartTransaction with a chargingProfile written by the operator is a PASS-THROUGH (the CSMS relays the profile, it does not build it)', async () => {
  const { api, sent } = operator()
  await api.remoteStartTransaction({ idTag: 'TAG', connectorId: 1 })
  assert.deepEqual([...api.passthrough], [])
  await api.remoteStartTransaction({ idTag: 'TAG', connectorId: 1, chargingProfile: { chargingProfilePurpose: 'TxProfile' } })
  assert.deepEqual([...api.passthrough], ['RemoteStartTransaction.chargingProfile'])
  assert.deepEqual(sent[1].body.charging_profile, { chargingProfilePurpose: 'TxProfile' })
})

test('DeleteCertificate with operator-supplied certificateHashData is a PASS-THROUGH; the other certificate operations are not', async () => {
  const { api } = operator(() => ({ status: 202, ok: true, body: { id: 'op-3' } }))
  await api.certificateOperation('GetInstalledCertificateIds', { certificateType: 'CentralSystemRootCertificate' })
  await api.extendedTriggerMessage('SignChargePointCertificate')
  assert.deepEqual([...api.passthrough], [])
  await api.certificateOperation('DeleteCertificate', { certificateHashData: { hashAlgorithm: 'SHA256' } })
  assert.deepEqual([...api.passthrough], ['DeleteCertificate.certificateHashData'])
})

test('firmwareSourceUrl: the deployment firmware source the operator prepares images from', () => {
  const { api } = operator()
  Object.assign((api as unknown as { csms: object }).csms, { env: { firmware: { sourceUrl: 'http://127.0.0.1:18990/firmware.bin' } } })
  assert.equal(api.firmwareSourceUrl(), 'http://127.0.0.1:18990/firmware.bin')
})

test('command(): HTTP 422 is BLOCKED only when the product does not know the command or option; any other 422 is a refused operator request (FAIL)', async () => {
  const unknownCommand = operator(() => ({ status: 422, ok: false, body: 'Failed to deserialize the JSON body into the target type: unknown variant `get_configuration`, expected one of `reset`' }))
  await assert.rejects(unknownCommand.api.reset('Hard'), BlockedError)
  const unknownField = operator(() => ({ status: 422, ok: false, body: 'Failed to deserialize the JSON body into the target type: keys: unknown field `keys`, expected `command`' }))
  await assert.rejects(unknownField.api.reset('Hard'), BlockedError)
  const invalidValue = operator(() => ({ status: 422, ok: false, body: 'Failed to deserialize the JSON body into the target type: connector_id: invalid type: string "x", expected i32' }))
  await assert.rejects(invalidValue.api.unlockConnector(1), (error: Error) => error.name === 'FailError')
  const validation = operator(() => ({ status: 422, ok: false, body: { code: 'VALIDATION_ERROR', message: 'Validation failed' } }))
  await assert.rejects(validation.api.unlockConnector(1), (error: Error) => error.name === 'FailError')
})

test('setSitePowerLimit: station power through the setup wizard, then a power limit on the station\'s location (the product\'s own smart charging, no energy policy)', async () => {
  const { api, sent } = operator((body) => {
    void body
    return { status: 200, ok: true, body: { locations: [{ id: 'loc-1' }] } }
  })
  await api.setSitePowerLimit(1, 11, 22)
  assert.deepEqual(
    sent.map((call) => `${call.method} ${call.path}`),
    ['PUT /api/v1/chargers/c-1/onboarding/complete', 'GET /api/v1/locations/my', 'POST /api/v1/smart-charging/locations/loc-1/power-limit'],
  )
  assert.deepEqual(sent[0].body.connectors, [{ id: 1, connector_type: 'Type2', power_kw: 22 }])
  assert.deepEqual(sent[2].body, { name: 'Harness site limit', max_site_power_kw: 11 })
  assert.ok(!sent.some((call) => call.path.includes('energy-policy')))
})

test('stationContractBinding: true only for a PKI pool operator of a deployment that opted pool operators in (OCPP_OCSP_CONFIG_PATH)', () => {
  const pooled = operator()
  const internals = pooled.api as unknown as { csms: object; station: { operator: { userId: string }; instance: { pkiOwners: Array<{ userId: string }> } } }
  internals.station.operator = { userId: 'u-1' }
  internals.station.instance = { pkiOwners: [{ userId: 'u-1' }] }
  Object.assign(internals.csms, { env: { ocsp: { baseUrl: 'http://127.0.0.1:18991/ocsp', stationContractBinding: true } } })
  assert.equal(pooled.api.stationContractBinding(), true)
  Object.assign(internals.csms, { env: { ocsp: { baseUrl: 'http://127.0.0.1:18991/ocsp' } } })
  assert.equal(pooled.api.stationContractBinding(), false)
  internals.station.instance = { pkiOwners: [] }
  Object.assign(internals.csms, { env: { ocsp: { baseUrl: 'http://127.0.0.1:18991/ocsp', stationContractBinding: true } } })
  assert.equal(pooled.api.stationContractBinding(), false)
})
