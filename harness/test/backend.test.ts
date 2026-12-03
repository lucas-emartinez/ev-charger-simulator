/**
 * Launcher configuration of the test CSMS (scripts/backend.ts): what each instance is started
 * with. Nothing here starts a process.
 */
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { backendEnvironment, ocspAllowList, SPECS, writePrivateFile } from '../scripts/backend.ts'
import { ocspResponderUrl } from '../src/csms/runtime.ts'

const certs = {
  caCert: '/c/ca.crt',
  serverCert: '/c/server.crt',
  serverKey: '/c/server.key',
  serverEcCert: '/c/server-ec.crt',
  serverEcKey: '/c/server-ec.key',
  stationCaCert: '/c/station-ca.crt',
  stationCaKey: '/c/station-ca.key',
  v2gCaCert: '/c/v2g-ca.crt',
  v2gCaKey: '/c/v2g-ca.key',
}

test('every PKI pool operator is allow-listed for its own path of the local OCSP responder and opts in to station-local contract binding', () => {
  const pool = [
    { email: 'a@x.test', password: 'p', userId: '11111111-1111-1111-1111-111111111111' },
    { email: 'b@x.test', password: 'p', userId: '22222222-2222-2222-2222-222222222222' },
  ]
  const base = 'http://127.0.0.1:18991/ocsp'
  assert.deepEqual(ocspAllowList(pool, base), [
    { owner_id: pool[0].userId, allowed_urls: [`${base}/${pool[0].userId}`], trust_station_contract_binding: true },
    { owner_id: pool[1].userId, allowed_urls: [`${base}/${pool[1].userId}`], trust_station_contract_binding: true },
  ])
  assert.equal(ocspResponderUrl(base, pool[1].userId), `${base}/${pool[1].userId}`)
})

test('the OCSP allow-list file is passed to the CSMS as OCPP_OCSP_CONFIG_PATH', () => {
  const env = backendEnvironment(SPECS.sp2, certs, { pki: '/r/pki-sp2.json', firmware: '/r/firmware-sp2.json', ocsp: '/r/ocsp-sp2.json' })
  assert.equal(env.OCPP_OCSP_CONFIG_PATH, '/r/ocsp-sp2.json')
  assert.equal(env.OCPP_PKI_CONFIG_PATH, '/r/pki-sp2.json')
  assert.equal(env.OCPP_FIRMWARE_CONFIG_PATH, '/r/firmware-sp2.json')
  assert.equal(backendEnvironment(SPECS.sp2, certs, {}).OCPP_OCSP_CONFIG_PATH, undefined)
})

test('sp2-upgrade is a second process of the sp2 deployment: same database and Redis, own ports, client-certificate trust store', () => {
  const upgrade = SPECS['sp2-upgrade']
  assert.equal(upgrade.sharesDeploymentWith, 'sp2')
  assert.equal(upgrade.database, SPECS.sp2.database)
  assert.equal(upgrade.redisDb, SPECS.sp2.redisDb)
  assert.equal(upgrade.tls, true)
  assert.equal(upgrade.securityProfile, 3)
  assert.notEqual(upgrade.apiPort, SPECS.sp2.apiPort)
  assert.notEqual(upgrade.ocppPort, SPECS.sp2.ocppPort)
  const configs = { pki: '/r/pki-sp2.json', firmware: '/r/firmware-sp2.json', ocsp: '/r/ocsp-sp2.json' }
  const env = backendEnvironment(upgrade, certs, configs)
  const sp2 = backendEnvironment(SPECS.sp2, certs, configs)
  assert.equal(env.DATABASE_URL, sp2.DATABASE_URL)
  assert.equal(env.REDIS_URL, sp2.REDIS_URL)
  assert.equal(env.JWT_SECRET, sp2.JWT_SECRET)
  assert.equal(env.OCPP_TLS_CLIENT_CA_PATH, certs.stationCaCert)
  assert.equal(sp2.OCPP_TLS_CLIENT_CA_PATH, undefined)
  assert.equal(env.OCPP_PORT, String(upgrade.ocppPort))
})

test('runtime secrets (.runtime/env.json, .runtime/jwt-secret) are written owner-only, also over an existing file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-private-'))
  try {
    const fresh = join(dir, 'jwt-secret')
    writePrivateFile(fresh, 'a')
    assert.equal(statSync(fresh).mode & 0o777, 0o600)
    const existing = join(dir, 'env.json')
    writeFileSync(existing, '{}')
    chmodSync(existing, 0o644)
    writePrivateFile(existing, '{"instances":{}}')
    assert.equal(statSync(existing).mode & 0o777, 0o600)
    assert.equal(readFileSync(existing, 'utf8'), '{"instances":{}}')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
