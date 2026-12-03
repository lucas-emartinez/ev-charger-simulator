/**
 * OCPP 1.6 station (src/station/station16.ts, handlers16.ts, model16.ts) against an in-process
 * mock Central System that only speaks `ocpp1.6`. No backend needed.
 */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocketServer, type WebSocket } from 'ws'
import { FailError } from '../src/dsl/verdict.ts'
import { HarnessError } from '../src/station/station.ts'
import { Station16 } from '../src/station/station16.ts'
import { CSMS_INITIATED_16 } from '../src/station/handlers16.ts'

type Json = Record<string, unknown>

const KEY_HEX = '0123456789abcdef0123456789abcdef01234567'

class MockCentralSystem {
  server = createServer()
  sockets = new WebSocketServer({ server: this.server, handleProtocols: (protocols) => (protocols.has('ocpp1.6') ? 'ocpp1.6' : false) })
  socket: WebSocket | undefined
  lastUpgrade: IncomingMessage | undefined
  received: Array<{ action: string; payload: Json }> = []
  nextTransactionId = 41
  private replies: Array<(frame: unknown[]) => void> = []
  private callWaiters: Array<{ action: string; resolve: (payload: Json) => void }> = []

  onCall(action: string, payload: Json): Json {
    if (action === 'BootNotification') return { status: 'Accepted', currentTime: new Date().toISOString(), interval: 120 }
    if (action === 'Heartbeat') return { currentTime: new Date().toISOString() }
    if (action === 'Authorize') return { idTagInfo: { status: payload.idTag === 'VALID' ? 'Accepted' : 'Invalid' } }
    if (action === 'StartTransaction') return { transactionId: ++this.nextTransactionId, idTagInfo: { status: 'Accepted' } }
    if (action === 'StopTransaction') return {}
    if (action === 'DataTransfer') return { status: 'UnknownVendorId' }
    return {}
  }

  async start(): Promise<string> {
    this.sockets.on('connection', (socket, request) => {
      this.socket = socket
      this.lastUpgrade = request
      socket.on('message', (data) => {
        const frame = JSON.parse(data.toString()) as unknown[]
        if (frame[0] === 2) {
          const action = frame[2] as string
          const payload = frame[3] as Json
          this.received.push({ action, payload })
          socket.send(JSON.stringify([3, frame[1], this.onCall(action, payload)]))
          const index = this.callWaiters.findIndex((w) => w.action === action)
          if (index >= 0) this.callWaiters.splice(index, 1)[0].resolve(payload)
        } else {
          this.replies.shift()?.(frame)
        }
      })
    })
    this.server.listen(0, '127.0.0.1')
    await once(this.server, 'listening')
    return `ws://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }

  call(action: string, payload: unknown): Promise<unknown[]> {
    return new Promise((resolve) => {
      this.replies.push(resolve)
      this.socket?.send(JSON.stringify([2, `cs-${Math.random().toString(16).slice(2)}`, action, payload]))
    })
  }

  raw(text: string): Promise<unknown[]> {
    return new Promise((resolve) => {
      this.replies.push(resolve)
      this.socket?.send(text)
    })
  }

  nextCall(action: string): Promise<Json> {
    return new Promise((resolve) => this.callWaiters.push({ action, resolve }))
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

async function connected(id: string, connectors = 1): Promise<Station16> {
  const station = new Station16({
    version: '1.6',
    station: { id, vendorName: 'Vendor', model: 'Model', connectors },
    connection: { wsUrl: url, securityProfile: 1, password: KEY_HEX, authKeyHex: true },
    timeoutMs: 1500,
  })
  const result = await station.connect()
  assert.equal(result.ok, true, result.error)
  return station
}

test('offers ocpp1.6 and sends the AuthorizationKey as its 20 raw bytes in Basic auth', async () => {
  const station = await connected('CP16-AUTH')
  try {
    assert.equal(cs.lastUpgrade?.headers['sec-websocket-protocol'], 'ocpp1.6')
    const header = String(cs.lastUpgrade?.headers.authorization ?? '')
    const decoded = Buffer.from(header.replace(/^Basic /, ''), 'base64')
    const expected = Buffer.concat([Buffer.from('CP16-AUTH:'), Buffer.from(KEY_HEX, 'hex')])
    assert.deepEqual(decoded, expected)
  } finally {
    station.dispose()
  }
})

test('boot, status of connector 0 and every connector, heartbeat interval from the CSMS', async () => {
  const station = await connected('CP16-BOOT', 2)
  try {
    cs.received = []
    const boot = await station.boot()
    assert.equal(boot.status, 'Accepted')
    assert.equal(station.model.heartbeatIntervalS, 120)
    assert.deepEqual(cs.received[0], { action: 'BootNotification', payload: { chargePointVendor: 'Vendor', chargePointModel: 'Model', chargePointSerialNumber: 'SN-CP16-BOOT', firmwareVersion: '1.0.0' } })
    await station.notifyAllConnectors()
    const statuses = cs.received.filter((m) => m.action === 'StatusNotification').map((m) => [m.payload.connectorId, m.payload.status, m.payload.errorCode])
    assert.deepEqual(statuses, [[0, 'Available', 'NoError'], [1, 'Available', 'NoError'], [2, 'Available', 'NoError']])
    await station.heartbeat()
    assert.equal(cs.received.at(-1)?.action, 'Heartbeat')
  } finally {
    station.dispose()
  }
})

test('a local transaction: StartTransaction keeps the CSMS transactionId; MeterValues and StopTransaction carry it', async () => {
  const station = await connected('CP16-TX')
  try {
    cs.received = []
    await station.statusNotification(1, 'Preparing')
    const start = await station.startTransaction({ connectorId: 1, idTag: 'VALID' })
    const transactionId = start.transactionId as number
    assert.equal(station.ongoingTransaction(1)?.transactionId, transactionId)
    assert.equal(cs.received.at(-1)?.payload.meterStart, 0)
    station.addEnergy(1, 250)
    await station.meterValues({ connectorId: 1, meterValue: [station.sampledMeterValue(1, 'Sample.Periodic')] })
    const meter = cs.received.at(-1)?.payload as Json
    assert.equal(meter.transactionId, transactionId)
    assert.deepEqual((meter.meterValue as Json[])[0].sampledValue, [{ value: '250', context: 'Sample.Periodic', measurand: 'Energy.Active.Import.Register', unit: 'Wh' }])
    station.addEnergy(1, 250)
    await station.stopTransaction({ reason: 'EVDisconnected' })
    const stop = cs.received.at(-1)?.payload as Json
    assert.equal(stop.transactionId, transactionId)
    assert.equal(stop.meterStop, 500)
    assert.equal(stop.reason, 'EVDisconnected')
    assert.equal(station.ongoingTransaction(1), undefined)
    assert.equal(station.model.connectors[0].transactionId, undefined)
  } finally {
    station.dispose()
  }
})

test('an offline transaction keeps the times it happened: StartTransaction and StopTransaction take an explicit timestamp', async () => {
  const station = await connected('CP16-OFFLINE')
  try {
    cs.received = []
    const started = '2026-01-01T10:00:00.000Z'
    const stopped = '2026-01-01T10:05:00.000Z'
    await station.startTransaction({ connectorId: 1, idTag: 'VALID', timestamp: started })
    assert.equal(cs.received.at(-1)?.payload.timestamp, started)
    assert.equal(station.ongoingTransaction(1)?.startedAt, started)
    await station.stopTransaction({ reason: 'Local', timestamp: stopped })
    assert.equal(cs.received.at(-1)?.payload.timestamp, stopped)
  } finally {
    station.dispose()
  }
})

test('messages the harness builds are validated against the 1.6 schemas before sending', async () => {
  const station = await connected('CP16-SCHEMA')
  try {
    await assert.rejects(station.authorize('X'.repeat(21)), (error) => error instanceof HarnessError && /invalid AuthorizeRequest/.test(error.message))
  } finally {
    station.dispose()
  }
})

test('default answers: RemoteStart, RemoteStop, GetConfiguration, ChangeConfiguration', async () => {
  const station = await connected('CP16-HANDLERS')
  try {
    const remoteStart = await cs.call('RemoteStartTransaction', { connectorId: 1, idTag: 'VALID' })
    assert.deepEqual(remoteStart[2], { status: 'Accepted' })
    assert.deepEqual(station.model.pendingRemoteStart, { connectorId: 1, idTag: 'VALID' })
    const unknownConnector = await cs.call('RemoteStartTransaction', { connectorId: 7, idTag: 'VALID' })
    assert.deepEqual(unknownConnector[2], { status: 'Rejected' })
    const stopUnknown = await cs.call('RemoteStopTransaction', { transactionId: 999 })
    assert.deepEqual(stopUnknown[2], { status: 'Rejected' })

    const some = await cs.call('GetConfiguration', { key: ['HeartbeatInterval', 'NoSuchKey', 'NumberOfConnectors'] })
    assert.deepEqual(some[2], {
      configurationKey: [
        { key: 'HeartbeatInterval', readonly: false, value: '300' },
        { key: 'NumberOfConnectors', readonly: true, value: '1' },
      ],
      unknownKey: ['NoSuchKey'],
    })
    const all = (await cs.call('GetConfiguration', {}))[2] as Json
    const keys = (all.configurationKey as Json[]).map((k) => k.key)
    assert.ok(keys.includes('SupportedFeatureProfiles'))
    assert.ok(!keys.includes('AuthorizationKey'), 'AuthorizationKey is write-only and never reported')

    assert.deepEqual((await cs.call('ChangeConfiguration', { key: 'HeartbeatInterval', value: '60' }))[2], { status: 'Accepted' })
    assert.equal(station.model.heartbeatIntervalS, 60)
    assert.deepEqual((await cs.call('ChangeConfiguration', { key: 'HeartbeatInterval', value: 'abc' }))[2], { status: 'Rejected' })
    assert.deepEqual((await cs.call('ChangeConfiguration', { key: 'NumberOfConnectors', value: '3' }))[2], { status: 'Rejected' })
    assert.deepEqual((await cs.call('ChangeConfiguration', { key: 'NoSuchKey', value: '3' }))[2], { status: 'NotSupported' })
    assert.equal(station.violations.length, 0)
    assert.deepEqual(station.unsolicited.map((c) => c.action).slice(0, 2), ['RemoteStartTransaction', 'RemoteStartTransaction'])
  } finally {
    station.dispose()
  }
})

test('TriggerMessage(Heartbeat) is accepted and followed by the Heartbeat; unknown connector is Rejected', async () => {
  const station = await connected('CP16-TRIGGER')
  try {
    const heartbeat = cs.nextCall('Heartbeat')
    assert.deepEqual((await cs.call('TriggerMessage', { requestedMessage: 'Heartbeat' }))[2], { status: 'Accepted' })
    assert.deepEqual(await heartbeat, {})
    assert.deepEqual((await cs.call('TriggerMessage', { requestedMessage: 'StatusNotification', connectorId: 9 }))[2], { status: 'Rejected' })
    await station.settle()
  } finally {
    station.dispose()
  }
})

test('a 2.0.1 action or a schema-invalid 1.6 request from the CSMS is a CSMS deviation answered with CALLERROR', async () => {
  const station = await connected('CP16-DEVIATION')
  try {
    const foreign = await cs.call('RequestStartTransaction', { idToken: { idToken: 'A', type: 'ISO14443' }, remoteStartId: 1 })
    assert.equal(foreign[0], 4)
    assert.equal(foreign[2], 'NotImplemented')
    const invalid = await cs.call('RemoteStartTransaction', { connectorId: 1 })
    assert.equal(invalid[0], 4)
    // OCPP-J 1.6 §4.2.3 spells it "Occurence" (and "FormationViolation"), unlike 2.0.1.
    assert.equal(invalid[2], 'OccurenceConstraintViolation')
    const extra = await cs.call('Reset', { type: 'Hard', extra: 1 })
    assert.equal(extra[2], 'FormationViolation')
    const malformed = await cs.raw('[2,"m-1","Reset"]')
    assert.equal(malformed[2], 'FormationViolation')
    assert.equal(station.violations.length, 4)
    assert.match(station.violations[0].message, /not an OCPP 1\.6 action/)
  } finally {
    station.dispose()
  }
})

test('expectCall scripts a CSMS-initiated 1.6 request; a non CSMS-initiated action is refused', async () => {
  const station = await connected('CP16-EXPECT')
  try {
    const pending = station.expectCall('RemoteStopTransaction', { respond: { status: 'Accepted' } })
    const reply = await cs.call('RemoteStopTransaction', { transactionId: 5 })
    assert.deepEqual(reply[2], { status: 'Accepted' })
    assert.equal((await pending).payload.transactionId, 5)
    assert.throws(() => station.expectCall('StartTransaction'), HarnessError)
    assert.ok(CSMS_INITIATED_16.includes('GetConfiguration'))
    assert.ok(!CSMS_INITIATED_16.includes('StartTransaction'))
  } finally {
    station.dispose()
  }
})

test('a schema-invalid CSMS response to a 1.6 request is a FAIL', async () => {
  const station = await connected('CP16-BADRESP')
  const original = cs.onCall.bind(cs)
  cs.onCall = (action, payload) => (action === 'Heartbeat' ? { currentTime: 'yesterday' } : original(action, payload))
  try {
    await assert.rejects(station.heartbeat(), (error) => error instanceof FailError && /violates the OCPP 1\.6 JSON schema/.test(error.message))
  } finally {
    cs.onCall = original
    station.dispose()
  }
})

test('waitForUnsolicited returns a CSMS request answered by the default handlers, already received or still to come, or undefined after the timeout', async () => {
  const station = await connected('CP16-UNSOLICITED')
  try {
    await cs.call('GetConfiguration', { key: ['HeartbeatInterval'] })
    const already = await station.waitForUnsolicited('GetConfiguration', 200)
    assert.deepEqual(already?.payload, { key: ['HeartbeatInterval'] })
    const later = station.waitForUnsolicited('ClearCache', 1000)
    await cs.call('ClearCache', {})
    assert.equal((await later)?.action, 'ClearCache')
    assert.equal(await station.waitForUnsolicited('UnlockConnector', 100), undefined)
  } finally {
    station.dispose()
  }
})

test('a failed validation of a scripted CSMS request is reported at the step of the expectation, not at whatever step was running', async () => {
  const station = await connected('CP16-STEP')
  try {
    const pending = station.expectCall('RemoteStopTransaction', {
      step: '1-2',
      validate: () => {
        throw new FailError({ step: '1 (extra manual action)', message: 'transactionId must be 5' })
      },
      respond: { status: 'Accepted' },
    })
    await cs.call('RemoteStopTransaction', { transactionId: 6 })
    await assert.rejects(pending, (error: FailError) => error.detail.step === '1-2' && error.detail.message === 'transactionId must be 5')
  } finally {
    station.dispose()
  }
})
