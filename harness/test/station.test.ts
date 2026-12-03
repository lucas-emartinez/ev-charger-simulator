/**
 * Station behaviour against an in-process mock CSMS (plain WebSocket). No backend needed.
 */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocketServer, type WebSocket } from 'ws'
import { FailError } from '../src/dsl/verdict.ts'
import { makeCa, makeLeaf } from '../src/pki/testPki.ts'
import { HarnessError, Station } from '../src/station/station.ts'

type Json = Record<string, unknown>

/** Minimal scriptable CSMS: answers station CALLs through `onCall`, and can send its own. */
class MockCsms {
  server: Server = createServer()
  sockets = new WebSocketServer({ server: this.server, handleProtocols: (protocols) => (protocols.has('ocpp2.0.1') ? 'ocpp2.0.1' : false) })
  socket: WebSocket | undefined
  received: unknown[][] = []
  onCall: (action: string, payload: Json) => unknown[] | null = (action) =>
    action === 'BootNotification'
      ? [{ currentTime: new Date().toISOString(), interval: 30, status: 'Accepted' }]
      : action === 'Heartbeat'
        ? [{ currentTime: new Date().toISOString() }]
        : [{}]
  private waiters: Array<(frame: unknown[]) => void> = []

  async start(): Promise<string> {
    this.sockets.on('connection', (socket) => {
      this.socket = socket
      socket.on('message', (data) => {
        const frame = JSON.parse(data.toString()) as unknown[]
        this.received.push(frame)
        if (frame[0] === 2) {
          const answer = this.onCall(frame[2] as string, frame[3] as Json)
          if (answer) socket.send(JSON.stringify(answer.length === 1 ? [3, frame[1], answer[0]] : answer.map((part) => (part === '$id' ? frame[1] : part))))
        } else {
          this.waiters.shift()?.(frame)
        }
      })
    })
    this.server.listen(0, '127.0.0.1')
    await once(this.server, 'listening')
    return `ws://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }

  /** Sends a CALL to the station and resolves with the station's reply frame. */
  call(action: string, payload: unknown, id = `csms-${Math.random().toString(16).slice(2)}`): Promise<unknown[]> {
    return new Promise((resolve) => {
      this.waiters.push(resolve)
      this.socket?.send(JSON.stringify([2, id, action, payload]))
    })
  }

  raw(text: string): Promise<unknown[]> {
    return new Promise((resolve) => {
      this.waiters.push(resolve)
      this.socket?.send(text)
    })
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

async function connected(id: string): Promise<Station> {
  const station = new Station({ version: '2.0.1', station: { id }, connection: { wsUrl: url, securityProfile: 1, password: 'unit-test-password-01' }, timeoutMs: 1500 })
  assert.deepEqual(await station.connect(), { ok: true })
  return station
}

test('boot sequence: BootNotification then the status of every connector, all schema-valid', async () => {
  const station = await connected('ST-BOOT')
  try {
    const response = await station.boot()
    assert.equal(response.status, 'Accepted')
    assert.equal(station.model.heartbeatIntervalS, 30)
    await station.notifyAllConnectors()
    const actions = csms.received.filter((frame) => frame[0] === 2).map((frame) => frame[2])
    assert.deepEqual(actions.slice(-2), ['BootNotification', 'StatusNotification'])
  } finally {
    station.dispose()
  }
})

test('an action unknown to OCPP 2.0.1 gets CALLERROR NotImplemented and is recorded as a CSMS deviation', async () => {
  const station = await connected('ST-UNKNOWN')
  try {
    const reply = await csms.call('SetDefaultTariff', {}, 'u-1')
    assert.deepEqual(reply.slice(0, 3), [4, 'u-1', 'NotImplemented'])
    assert.equal(station.violations.length, 1)
    assert.match(station.violations[0].message, /not an OCPP 2\.0\.1 action/)
  } finally {
    station.dispose()
  }
})

test('a station-initiated action sent by the CSMS gets CALLERROR NotSupported, never a result', async () => {
  const station = await connected('ST-DIRECTION')
  try {
    const reply = await csms.call('Heartbeat', {}, 'd-1')
    assert.deepEqual(reply.slice(0, 3), [4, 'd-1', 'NotSupported'])
    assert.equal(station.violations.length, 1)
  } finally {
    station.dispose()
  }
})

test('a schema-invalid CSMS request is answered with the matching RPC error and recorded', async () => {
  const station = await connected('ST-SCHEMA')
  try {
    assert.deepEqual((await csms.call('Reset', {}, 's-1')).slice(0, 3), [4, 's-1', 'OccurrenceConstraintViolation'])
    assert.deepEqual((await csms.call('Reset', { type: 'Soft' }, 's-2')).slice(0, 3), [4, 's-2', 'PropertyConstraintViolation'])
    assert.deepEqual((await csms.call('Reset', { type: 'OnIdle', evseId: 'one' }, 's-3')).slice(0, 3), [4, 's-3', 'TypeConstraintViolation'])
    assert.deepEqual((await csms.call('Reset', { type: 'OnIdle', bogus: true }, 's-4')).slice(0, 3), [4, 's-4', 'FormatViolation'])
    assert.equal(station.violations.length, 4)
    const garbage = await csms.raw('this is not json')
    assert.deepEqual(garbage.slice(0, 3), [4, '-1', 'RpcFrameworkError'])
    assert.equal(station.violations.length, 5)
  } finally {
    station.dispose()
  }
})

test('unsolicited valid requests are answered with the conformant default and their follow-ups are sent', async () => {
  const station = await connected('ST-DEFAULT')
  try {
    const reply = await csms.call('GetBaseReport', { requestId: 77, reportBase: 'SummaryInventory' }, 'g-1')
    assert.deepEqual(reply, [3, 'g-1', { status: 'Accepted' }])
    await station.settle()
    const reports = csms.received.filter((frame) => frame[0] === 2 && frame[2] === 'NotifyReport').map((frame) => frame[3] as Json)
    assert.ok(reports.length >= 1)
    assert.equal(reports.at(-1)?.requestId, 77)
    assert.equal(reports.at(-1)?.tbc, false)
    assert.deepEqual(station.unsolicited.map((call) => call.action), ['GetBaseReport'])
    assert.equal(station.violations.length, 0)
  } finally {
    station.dispose()
  }
})

test('expectCall validates the request, answers what the script dictates and reports failures with evidence', async () => {
  const station = await connected('ST-EXPECT')
  try {
    const pending = station.expectCall('Reset', { step: 1, respond: { status: 'Rejected' }, validate: (request) => assert.equal(request.type, 'OnIdle') })
    const reply = await csms.call('Reset', { type: 'OnIdle' }, 'e-1')
    assert.deepEqual(reply, [3, 'e-1', { status: 'Rejected' }])
    assert.deepEqual((await pending).response, { status: 'Rejected' })
    assert.equal(station.unsolicited.length, 0)

    // A failed tool validation still answers the CSMS, then rejects with a FailError carrying the step.
    const failing = station.expectCall('Reset', {
      step: 7,
      validate: (request) => {
        if (request.evseId !== undefined) throw new FailError({ message: 'ResetRequest.evseId must be omitted', expected: 'omitted', received: request.evseId })
      },
    })
    failing.catch(() => undefined)
    await csms.call('Reset', { type: 'OnIdle', evseId: 1 }, 'e-2')
    await assert.rejects(failing, (error: FailError) => error.detail.step === 7 && error.detail.received === 1)

    // `match` leaves non-matching calls to the default behaviour.
    const matched = station.expectCall('GetVariables', { match: (request) => JSON.stringify(request).includes('OfflineThreshold') })
    await csms.call('GetVariables', { getVariableData: [{ component: { name: 'TxCtrlr' }, variable: { name: 'TxStopPoint' } }] }, 'e-3')
    assert.deepEqual(station.unsolicited.map((call) => call.action), ['GetVariables'])
    await csms.call('GetVariables', { getVariableData: [{ component: { name: 'OCPPCommCtrlr' }, variable: { name: 'OfflineThreshold' } }] }, 'e-4')
    assert.equal(((await matched).response?.getVariableResult as Json[])[0].attributeValue, '60')

    // Scripted CALLERROR.
    const errored = station.expectCall('ClearCache', { respondError: { code: 'NotSupported', description: 'no cache' } })
    assert.deepEqual((await csms.call('ClearCache', {}, 'e-5')).slice(0, 4), [4, 'e-5', 'NotSupported', 'no cache'])
    assert.equal((await errored).error?.code, 'NotSupported')

    // Nothing arrives: FAIL naming the missing request.
    await assert.rejects(station.expectCall('UnlockConnector', { timeoutMs: 100 }), /CSMS did not send UnlockConnectorRequest within 100 ms/)
    // A case may not expect something only a station can send.
    assert.throws(() => station.expectCall('Heartbeat'), HarnessError)
  } finally {
    station.dispose()
  }
})

test('CSMS answers are validated: schema-invalid results, CALLERRORs and timeouts are FAILs; invalid harness requests are ERRORs', async () => {
  const station = await connected('ST-SEND')
  const original = csms.onCall
  try {
    csms.onCall = () => [{ currentTime: 'yesterday' }]
    await assert.rejects(station.heartbeat(), (error: FailError) => error instanceof FailError && /violates the OCPP 2.0.1 JSON schema/.test(error.message))
    csms.onCall = () => [4, '$id', 'InternalError', 'boom', {}]
    await assert.rejects(station.heartbeat(), (error: FailError) => error instanceof FailError && (error.detail.received as Json).errorCode === 'InternalError')
    assert.equal((await station.sendExpectingError('Heartbeat', {})).errorCode, 'InternalError')
    csms.onCall = () => null
    await assert.rejects(station.heartbeat({ timeoutMs: 100 }), /did not answer HeartbeatRequest within 100 ms/)
    csms.onCall = original
    await assert.rejects(station.send('BootNotification', { reason: 'PowerUp' }), HarnessError)
    await assert.rejects(station.send('Heartbeat', {}).then(() => station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized' })), HarnessError)
  } finally {
    csms.onCall = original
    station.dispose()
  }
})

test('transaction events carry a stable transactionId and a seqNo that starts at 0 and increments', async () => {
  const station = await connected('ST-TX')
  try {
    await station.transactionEvent({ eventType: 'Started', triggerReason: 'CablePluggedIn', chargingState: 'EVConnected', evseId: 1, connectorId: 1 })
    await station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized', idToken: { idToken: 'ABC', type: 'ISO14443' } })
    assert.equal(station.ongoingTransaction(1)?.seqNo, 2)
    await station.transactionEvent({ eventType: 'Ended', triggerReason: 'StopAuthorized', stoppedReason: 'Local' })
    const events = csms.received.filter((frame) => frame[0] === 2 && frame[2] === 'TransactionEvent').slice(-3).map((frame) => frame[3] as Json)
    assert.deepEqual(events.map((event) => event.seqNo), [0, 1, 2])
    assert.deepEqual(events.map((event) => event.eventType), ['Started', 'Updated', 'Ended'])
    assert.equal(new Set(events.map((event) => (event.transactionInfo as Json).transactionId)).size, 1)
    assert.deepEqual(events[0].evse, { id: 1, connectorId: 1 })
    assert.equal(station.ongoingTransaction(1), undefined)
  } finally {
    station.dispose()
  }
})

test('a refused upgrade reports the HTTP status', async () => {
  const refusing = createServer((_, response) => response.writeHead(401).end())
  refusing.on('upgrade', (_, socket) => socket.end('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n'))
  refusing.listen(0, '127.0.0.1')
  await once(refusing, 'listening')
  const station = new Station({
    version: '2.0.1',
    station: { id: 'ST-401' },
    connection: { wsUrl: `ws://127.0.0.1:${(refusing.address() as AddressInfo).port}`, securityProfile: 1, password: 'wrong-password-000001' },
  })
  try {
    const result = await station.connect()
    assert.equal(result.ok, false)
    assert.equal(result.httpStatus, 401)
  } finally {
    station.dispose()
    refusing.close()
  }
})

test('connect({ url }) opens this attempt on another CSMS endpoint (a NetworkConnectionProfile URL) and keeps the configured one', async () => {
  const other = createServer((_, response) => response.writeHead(403).end())
  const paths: string[] = []
  other.on('upgrade', (request, socket) => {
    paths.push(request.url ?? '')
    socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n')
  })
  other.listen(0, '127.0.0.1')
  await once(other, 'listening')
  const station = new Station({
    version: '2.0.1',
    station: { id: 'ST-URL' },
    connection: { wsUrl: 'ws://127.0.0.1:9', securityProfile: 1, password: 'configured-password-01' },
  })
  try {
    const result = await station.connect({ url: `ws://127.0.0.1:${(other.address() as AddressInfo).port}/ocpp` })
    assert.equal(result.httpStatus, 403)
    assert.deepEqual(paths, ['/ocpp/ST-URL'])
    assert.equal(station.connection.wsUrl, 'ws://127.0.0.1:9')
  } finally {
    station.dispose()
    other.close()
  }
})

test('connect() names a refusal only when the CSMS refused: a 4xx upgrade answer or a TLS alert, not an unreachable port', async () => {
  // WebSocket upgrade refused with 4xx.
  const refusing = createServer((_, response) => response.writeHead(403).end())
  refusing.on('upgrade', (_, socket) => socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n'))
  refusing.listen(0, '127.0.0.1')
  await once(refusing, 'listening')
  // TLS handshake refused with an alert: the listener demands a client certificate the attempt does not present.
  const ca = makeCa('Refusal Test CA')
  const leaf = makeLeaf('localhost', ca)
  const tls = createHttpsServer({ cert: leaf.pem, key: leaf.key, ca: ca.pem, requestCert: true, rejectUnauthorized: true })
  tls.listen(0)
  await once(tls, 'listening')
  // A port nobody listens on: the connection never reaches a CSMS.
  const closed = createServer()
  closed.listen(0, '127.0.0.1')
  await once(closed, 'listening')
  const closedPort = (closed.address() as AddressInfo).port
  await new Promise((resolve) => closed.close(resolve))
  const attempt = async (wsUrl: string, securityProfile: 1 | 2) => {
    const station = new Station({ version: '2.0.1', station: { id: 'ST-REFUSAL' }, connection: { wsUrl, securityProfile, password: 'refusal-test-password1', caCert: ca.pem } })
    try {
      return await station.connect()
    } finally {
      station.dispose()
    }
  }
  try {
    const upgrade = await attempt(`ws://127.0.0.1:${(refusing.address() as AddressInfo).port}`, 1)
    assert.equal(upgrade.ok, false)
    assert.deepEqual(upgrade.refusal, { kind: 'websocket-upgrade', detail: 'HTTP 403' })
    const handshake = await attempt(`wss://localhost:${(tls.address() as AddressInfo).port}`, 2)
    assert.equal(handshake.ok, false)
    assert.equal(handshake.refusal?.kind, 'tls-alert')
    assert.match(handshake.refusal?.detail ?? '', /alert/)
    const unreachable = await attempt(`ws://127.0.0.1:${closedPort}`, 1)
    assert.equal(unreachable.ok, false)
    assert.equal(unreachable.refusal, undefined)
  } finally {
    refusing.close()
    tls.close()
  }
})
