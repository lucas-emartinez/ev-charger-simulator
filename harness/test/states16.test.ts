/**
 * Reusable states of the OCPP 1.6 CSMS test cases (src/dsl/states16.ts) and defineCase16,
 * against an in-process mock Central System. No backend needed.
 */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocketServer, type WebSocket } from 'ws'
import type { OperatorApi } from '../src/csms/referenceCsms.ts'
import { TestContext16, type TestSystemConfig16 } from '../src/dsl/context16.ts'
import { defineCase16 } from '../src/dsl/define16.ts'
import { FailError } from '../src/dsl/verdict.ts'
import { ExchangeLog } from '../src/station/exchange.ts'
import { Station16 } from '../src/station/station16.ts'

type Json = Record<string, unknown>

class MockCentralSystem {
  server = createServer()
  sockets = new WebSocketServer({ server: this.server, handleProtocols: (protocols) => (protocols.has('ocpp1.6') ? 'ocpp1.6' : false) })
  socket: WebSocket | undefined
  received: Array<{ action: string; payload: Json }> = []
  authorizeStatus = 'Accepted'
  async start(): Promise<string> {
    this.sockets.on('connection', (socket) => {
      this.socket = socket
      socket.on('message', (data) => {
        const frame = JSON.parse(data.toString()) as unknown[]
        if (frame[0] !== 2) return
        const action = frame[2] as string
        const payload = frame[3] as Json
        this.received.push({ action, payload })
        const answer: Json =
          action === 'BootNotification' ? { status: 'Accepted', currentTime: new Date().toISOString(), interval: 60 }
            : action === 'Authorize' ? { idTagInfo: { status: this.authorizeStatus } }
              : action === 'StartTransaction' ? { transactionId: 7, idTagInfo: { status: 'Accepted' } }
                : {}
        socket.send(JSON.stringify([3, frame[1], answer]))
      })
    })
    this.server.listen(0, '127.0.0.1')
    await once(this.server, 'listening')
    return `ws://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }
  stop(): void {
    for (const client of this.sockets.clients) client.terminate()
    this.sockets.close()
    this.server.close()
  }
}

const cs = new MockCentralSystem()
let url = ''
before(async () => {
  url = await cs.start()
})
after(() => cs.stop())

function config(): TestSystemConfig16 {
  return {
    vendorName: 'Unit',
    model: 'U-16',
    connectorId: 1,
    validIdTag: 'VALID1',
    validIdTag2: 'VALID2',
    invalidIdTag: 'INVALID',
    parentIdTag: 'PARENT',
    transactionDurationMs: 1,
    meterValuesIntervalMs: 1,
    energyPerIntervalWh: 100,
  }
}

function context(id: string): { t: TestContext16; station: Station16 } {
  const log = new ExchangeLog()
  const station = new Station16({ version: '1.6', station: { id, vendorName: 'Unit', model: 'U-16', connectors: 2 }, connection: { wsUrl: url, securityProfile: 1, password: 'unit-test-password-01' }, log, timeoutMs: 2000 })
  const t = new TestContext16({ caseId: 'TC_000_CSMS', station, csms: {} as OperatorApi, cfg: config(), log, stationFactory: async () => { throw new Error('unused') } })
  cs.received = []
  cs.authorizeStatus = 'Accepted'
  return { t, station }
}

const sequence = () => cs.received.map((m) => (m.action === 'StatusNotification' ? `Status(${m.payload.connectorId},${m.payload.status})` : m.action))

test('Booted: connect, BootNotification with the configured vendor/model, Available for connector 0 and each connector', async () => {
  const { t, station } = context('CP16-BOOTED')
  try {
    await t.state.reach('Booted')
    assert.deepEqual(sequence(), ['BootNotification', 'Status(0,Available)', 'Status(1,Available)', 'Status(2,Available)'])
    assert.equal(cs.received[0].payload.chargePointVendor, 'Unit')
    assert.equal(cs.received[0].payload.chargePointModel, 'U-16')
    assert.equal(t.state.current, 'Booted')
    assert.ok(t.log.entries.some((e) => e.step === 'Booted.1-2'))
  } finally {
    station.dispose()
  }
})

test('Charging: Booted, then Authorized, then Preparing, StartTransaction, Charging on the configured connector', async () => {
  const { t, station } = context('CP16-CHARGING')
  try {
    await t.state.reach('Charging')
    assert.deepEqual(sequence(), ['BootNotification', 'Status(0,Available)', 'Status(1,Available)', 'Status(2,Available)', 'Authorize', 'Status(1,Preparing)', 'StartTransaction', 'Status(1,Charging)'])
    assert.equal(cs.received[4].payload.idTag, 'VALID1')
    assert.deepEqual({ connectorId: cs.received[6].payload.connectorId, idTag: cs.received[6].payload.idTag }, { connectorId: 1, idTag: 'VALID1' })
    assert.equal(station.ongoingTransaction(1)?.transactionId, 7)
    assert.equal(t.state.current, 'Charging')
  } finally {
    station.dispose()
  }
})

test('Charging with a reservationId: StartTransaction carries it (a transaction on a reserved connector)', async () => {
  const { t, station } = context('CP16-CHARGING-RES')
  try {
    await t.state.reach('Booted')
    await t.state.charging({ reservationId: 4242 })
    const start = cs.received.find((m) => m.action === 'StartTransaction')
    assert.equal(start?.payload.reservationId, 4242)
    assert.equal(t.state.current, 'Charging')
  } finally {
    station.dispose()
  }
})

test('Authorized fails at its own step when the Central System does not accept the configured valid idTag', async () => {
  const { t, station } = context('CP16-AUTH-FAIL')
  cs.authorizeStatus = 'Blocked'
  try {
    await assert.rejects(t.state.reach('Authorized'), (error) => error instanceof FailError && error.detail.step === 'Authorized.1-2' && error.detail.received === 'Blocked')
  } finally {
    station.dispose()
  }
})

test('defineCase16 accepts the 1.6 ids (TC_001_CSMS, TC_004_1_CSMS) and refuses others', () => {
  const run = async () => undefined
  assert.equal(defineCase16({ id: 'TC_004_1_CSMS', title: 'x', versions: ['1.6'], run }).id, 'TC_004_1_CSMS')
  assert.equal(defineCase16({ id: 'TC_001_CSMS', title: 'x', versions: ['1.6'], run }).id, 'TC_001_CSMS')
  assert.throws(() => defineCase16({ id: 'TC_B_01_CSMS', title: 'x', versions: ['1.6'], run }))
  assert.throws(() => defineCase16({ id: 'TC_001_CS', title: 'x', versions: ['1.6'], run }))
})
