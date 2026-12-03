import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createServer as createTlsServer } from 'node:https'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'
import { OcppClient, type OcppConnectionConfig } from '../src/main/websocket/ocpp-client.ts'

function config(url: string): OcppConnectionConfig {
  return { url, chargePointId: 'lab-1', securityProfile: 1, subprotocol: 'ocpp1.6' }
}

test('profile 2 verifies the server against trusted roots or the selected lab CA', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ocpp-test-cert-'))
  const certPath = join(dir, 'cert.pem')
  const keyPath = join(dir, 'key.pem')
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1',
      '-keyout', keyPath, '-out', certPath], { stdio: 'ignore' })
    const cert = readFileSync(certPath, 'utf8')
    const server = createTlsServer({ cert, key: readFileSync(keyPath) })
    const sockets = new WebSocketServer({ server })
    server.listen(0, '127.0.0.1')
    const client = new OcppClient('lab', () => {})
    client.setReconnectConfig({ enabled: false })
    try {
      await once(server, 'listening')
      const { port } = server.address() as AddressInfo
      const tlsConfig: OcppConnectionConfig = { ...config(`ws://127.0.0.1:${port}`), securityProfile: 2 }
      assert.equal((await client.connect(tlsConfig)).success, false)
      assert.equal((await client.connect({ ...tlsConfig, tlsCaCert: cert })).success, true)
    } finally {
      client.disconnect()
      sockets.close()
      server.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a cancelled handshake settles the pending connect and leaves the client disconnected', async () => {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const client = new OcppClient('lab', () => {})
  try {
    const { port } = server.address() as AddressInfo
    const pending = client.connect(config(`ws://127.0.0.1:${port}/ocpp`))
    client.disconnect()
    assert.equal((await pending).success, false)
    assert.equal(client.connected, false)
    assert.equal(client.reconnecting, false)
  } finally {
    server.close()
  }
})

test('only a reopened socket reports a reconnect', async () => {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await once(server, 'listening')
  const statuses: boolean[] = []
  let reopened!: () => void
  const ready = new Promise<void>((resolve) => { reopened = resolve })
  const client = new OcppClient('lab', (event) => {
    const data = event.data as { connected?: boolean; reconnected?: boolean }
    if (event.type === 'status' && data.connected) {
      statuses.push(Boolean(data.reconnected))
      if (statuses.length === 2) reopened()
    }
  })
  try {
    client.setReconnectConfig({ retryBackOffWaitMinimum: 0, retryBackOffRandomRange: 0 })
    const { port } = server.address() as AddressInfo
    assert.equal((await client.connect(config(`ws://127.0.0.1:${port}/ocpp`))).success, true)
    for (const socket of server.clients) socket.close()
    await ready
    assert.deepEqual(statuses, [false, true])
  } finally {
    client.disconnect()
    server.close()
  }
})
