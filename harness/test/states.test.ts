/**
 * Reusable states of the core (src/dsl/states.ts) and the test PKI, against an in-process
 * mock CSMS. No backend needed.
 */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { X509Certificate } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocketServer, type WebSocket } from 'ws'
import type { OperatorApi } from '../src/csms/referenceCsms.ts'
import { TestContext, type TestSystemConfig } from '../src/dsl/context.ts'
import { FailError } from '../src/dsl/verdict.ts'
import { generateCsr, makeCa, makeLeaf, signCsr, verifyIssuedChain } from '../src/pki/testPki.ts'
import { ExchangeLog } from '../src/station/exchange.ts'
import { Station } from '../src/station/station.ts'

type Json = Record<string, unknown>

const root = makeCa('Unit Test Station CA')

/** CSMS double: answers station calls through `onCall`, and can push its own CALLs. */
class MockCsms {
  server = createServer()
  sockets = new WebSocketServer({ server: this.server, handleProtocols: (protocols) => (protocols.has('ocpp2.0.1') ? 'ocpp2.0.1' : false) })
  socket: WebSocket | undefined
  received: Array<{ action: string; payload: Json }> = []
  onCall: (action: string, payload: Json) => Json = (action) =>
    action === 'BootNotification' ? { currentTime: new Date().toISOString(), interval: 30, status: 'Accepted' }
      : action === 'Authorize' ? { idTokenInfo: { status: 'Accepted' } }
        : action === 'TransactionEvent' ? { idTokenInfo: { status: 'Accepted' } }
          : {}
  async start(): Promise<string> {
    this.sockets.on('connection', (socket) => {
      this.socket = socket
      socket.on('message', (data) => {
        const frame = JSON.parse(data.toString()) as unknown[]
        if (frame[0] !== 2) return
        const action = frame[2] as string
        const payload = frame[3] as Json
        this.received.push({ action, payload })
        const answer = this.onCall(action, payload)
        if (action === 'TransactionEvent' && !payload.idToken) delete answer.idTokenInfo
        socket.send(JSON.stringify([3, frame[1], answer]))
      })
    })
    this.server.listen(0, '127.0.0.1')
    await once(this.server, 'listening')
    return `ws://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }
  push(action: string, payload: Json): void {
    this.socket?.send(JSON.stringify([2, `csms-${Math.random().toString(16).slice(2)}`, action, payload]))
  }
  stop(): void {
    for (const client of this.sockets.clients) client.terminate()
    this.sockets.close()
    this.server.close()
  }
}

const csms = new MockCsms()
let url = ''
before(async () => {
  url = await csms.start()
})
after(() => csms.stop())

function config(): TestSystemConfig {
  return {
    vendorName: 'Unit',
    model: 'U-1',
    evseId: 1,
    connectorId: 1,
    validIdToken: { idToken: 'VALID1', type: 'ISO14443' },
    validIdToken2: { idToken: 'VALID2', type: 'ISO14443' },
    invalidIdToken: { idToken: 'INVALID', type: 'ISO14443' },
    groupIdToken: { idToken: 'GROUP', type: 'Central' },
    masterPassGroupId: 'MASTER',
    transactionDurationMs: 1,
    meterValuesIntervalMs: 1,
    energyPerIntervalWh: 100,
    stationCa: root,
  }
}

async function context(id: string, operator: Partial<OperatorApi> = {}, evses = 1): Promise<{ t: TestContext; station: Station }> {
  const log = new ExchangeLog()
  const station = new Station({ version: '2.0.1', station: { id, vendorName: 'Unit', model: 'U-1', evses }, connection: { wsUrl: url, securityProfile: 1, password: 'unit-test-password-01' }, log, timeoutMs: 2000 })
  const t = new TestContext({ caseId: 'TC_X_00_CSMS', station, csms: operator as OperatorApi, cfg: config(), log, stationFactory: async () => { throw new Error('unused') } })
  csms.received = []
  return { t, station }
}

test('test PKI: expired leaves, CSR signing and chain verification against the configured root', () => {
  const expired = makeLeaf('CS-1', root, { clientAuth: true, notBefore: new Date(Date.now() - 5 * 86_400_000), notAfter: new Date(Date.now() - 86_400_000) })
  assert.ok(Date.parse(new X509Certificate(expired.pem).validTo) < Date.now())
  assert.equal(new X509Certificate(expired.pem).subject.includes('CN=CS-1'), true)
  const csr = generateCsr({ commonName: 'CS-1', organization: 'Unit' })
  const chain = signCsr(csr.pem, root)
  assert.equal(verifyIssuedChain(chain, root.pem, csr.key).ok, true)
  const other = makeCa('Other CA')
  assert.equal(verifyIssuedChain(chain, other.pem, csr.key).ok, false, 'a chain that does not verify to the configured root must be refused')
  assert.equal(verifyIssuedChain(chain, root.pem, generateCsr({ commonName: 'CS-1', organization: 'Unit' }).key).ok, false, 'a certificate without the CSR key must be refused')
  assert.equal(verifyIssuedChain('garbage', root.pem, csr.key).ok, false)
})

test('RenewChargingStationCertificate: trigger, SignCertificate Accepted, CertificateSigned verified and stored', async () => {
  const { t, station } = await context('ST-RENEW', { triggerMessage: async () => { csms.push('TriggerMessage', { requestedMessage: 'SignChargingStationCertificate' }); return { messageId: 'm', raw: {} } } })
  csms.onCall = (action, payload) => {
    if (action === 'SignCertificate') {
      setTimeout(() => csms.push('CertificateSigned', { certificateChain: signCsr(String(payload.csr), root), certificateType: 'ChargingStationCertificate' }), 20)
      return { status: 'Accepted' }
    }
    return action === 'BootNotification' ? { currentTime: new Date().toISOString(), interval: 30, status: 'Accepted' } : {}
  }
  try {
    const renewed = await t.state.renewChargingStationCertificate()
    assert.ok(renewed.pem.includes('BEGIN CERTIFICATE') && renewed.key.includes('PRIVATE KEY'))
    assert.equal(station.model.certificates.find((c) => c.certificateType === 'ChargingStationCertificate')?.pem, renewed.pem)
    assert.deepEqual(csms.received.map((c) => c.action).filter((a) => a === 'SignCertificate'), ['SignCertificate'])
  } finally {
    station.dispose()
  }
})

test('RenewChargingStationCertificate fails when the CSMS signs with another root', async () => {
  const foreign = makeCa('Foreign CA')
  const { t, station } = await context('ST-RENEW-BAD', { triggerMessage: async () => { csms.push('TriggerMessage', { requestedMessage: 'SignChargingStationCertificate' }); return { messageId: 'm', raw: {} } } })
  csms.onCall = (action, payload) => {
    if (action === 'SignCertificate') {
      setTimeout(() => csms.push('CertificateSigned', { certificateChain: signCsr(String(payload.csr), foreign), certificateType: 'ChargingStationCertificate' }), 20)
      return { status: 'Accepted' }
    }
    return action === 'BootNotification' ? { currentTime: new Date().toISOString(), interval: 30, status: 'Accepted' } : {}
  }
  try {
    await assert.rejects(t.state.renewChargingStationCertificate(), (error) => error instanceof FailError && /configured CSMS root/.test(error.detail.message))
  } finally {
    station.dispose()
  }
})

test('energyTransferStartedOn drives a second EVSE in the official order and leaves the configured EVSE state alone', async () => {
  const { t, station } = await context('ST-TWO-EVSE', {}, 2)
  csms.onCall = new MockCsms().onCall
  try {
    await t.state.reach('EnergyTransferStarted')
    await t.state.energyTransferStartedOn(2, t.cfg.validIdToken2)
    assert.equal(t.state.current, 'EnergyTransferStarted')
    const second = csms.received.slice(csms.received.findIndex((c) => c.action === 'Authorize' && (c.payload.idToken as Json).idToken === 'VALID2'))
    assert.deepEqual(second.map((c) => c.action), ['Authorize', 'TransactionEvent', 'StatusNotification', 'TransactionEvent', 'TransactionEvent'])
    assert.equal(second[1].payload.eventType, 'Started')
    assert.deepEqual(second[1].payload.evse, { id: 2, connectorId: 1 })
    assert.equal((second[4].payload.transactionInfo as Json).chargingState, 'Charging')
    assert.equal(second[4].payload.evse, undefined, 'the Charging update does not repeat the EVSE')
    assert.notEqual((second[4].payload.transactionInfo as Json).transactionId, station.ongoingTransaction(1)?.id)
  } finally {
    station.dispose()
  }
})

test('EVDisconnected puts the scripted meter values before the Transaction.End sample', async () => {
  const { t, station } = await context('ST-ENDED')
  csms.onCall = new MockCsms().onCall
  try {
    await t.state.reach('EVConnectedPostSession')
    const sample = station.sampledMeterValue(1, 'Sample.Periodic')
    await t.state.evDisconnected({ meterValue: [sample] })
    const ended = csms.received.find((c) => c.action === 'TransactionEvent' && c.payload.eventType === 'Ended')
    const contexts = (ended?.payload.meterValue as Json[]).map((m) => ((m.sampledValue as Json[])[0].context))
    assert.deepEqual(contexts, ['Sample.Periodic', 'Transaction.End'])
    assert.equal(t.state.current, 'EVDisconnected')
  } finally {
    station.dispose()
  }
})

test('GetInstalledCertificates answers with the hash data of the configured certificate of the requested type', async () => {
  const { t, station } = await context('ST-CERTS', {
    sendAction: async (action: string, payload: Json) => { csms.push(action, payload); return { messageId: 'm', raw: {} } },
  })
  csms.onCall = new MockCsms().onCall
  try {
    await t.state.booted()
    const ca = makeCa('Unit CSMS Root')
    station.model.certificates.push({ certificateType: 'CSMSRootCertificate', pem: ca.pem, hashData: { hashAlgorithm: 'SHA256', issuerNameHash: '', issuerKeyHash: '', serialNumber: '' } })
    const request = await t.state.getInstalledCertificates(['CSMSRootCertificate'])
    assert.deepEqual(request.certificateType, ['CSMSRootCertificate'])
    await assert.rejects(t.state.getInstalledCertificates(['V2GRootCertificate'], { label: 'Missing' }))
  } finally {
    station.dispose()
  }
})

test('StopAuthorized from EnergyTransferSuspended resumes the same transaction instead of opening a second one', async () => {
  const { t, station } = await context('ST-SUSPENDED')
  csms.onCall = new MockCsms().onCall
  try {
    await t.state.reach('EnergyTransferSuspended')
    const id = station.ongoingTransaction(1)?.id
    await t.state.stopAuthorized()
    assert.equal(station.ongoingTransaction(1)?.id, id)
    const started = csms.received.filter((c) => c.action === 'TransactionEvent' && c.payload.eventType === 'Started')
    assert.equal(started.length, 1)
    const last = csms.received.filter((c) => c.action === 'TransactionEvent').slice(-2)
    assert.equal((last[0].payload.transactionInfo as Json).chargingState, 'Charging')
    assert.equal(last[1].payload.triggerReason, 'StopAuthorized')
  } finally {
    station.dispose()
  }
})

test('an operator action the official script does not have runs as a step and leaves a note on the verdict', async () => {
  const { t, station } = await context('CS-EXTRA')
  try {
    let ran = false
    await t.extraManualAction('5-6', 'Operator activates profile 3 with the station certificate', 'POST /protocol-security/{id}/profile3', async () => {
      ran = true
    })
    assert.equal(ran, true)
    assert.deepEqual(t.notes, [
      'EXTRA MANUAL ACTION (step 5-6): Operator activates profile 3 with the station certificate, through POST /protocol-security/{id}/profile3. The official script has no such action; this PASS depends on it.',
    ])
  } finally {
    station.dispose()
  }
})
