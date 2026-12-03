import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'

import { ENCRYPTED_PREFIX, StateStore, isStateFile, writeFileAtomic, type StateCipher } from './state-store'

let root = ''
let stateDir = ''
let legacyDir = ''

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'sim-state-'))
  stateDir = path.join(root, 'state')
  legacyDir = path.join(root, 'configs')
  await mkdir(legacyDir, { recursive: true })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('state store', () => {
  test('moves a store file an older build left among the saved configs', async () => {
    const old = JSON.stringify({ state: { tabOrder: ['a'] }, version: 0 })
    await writeFile(path.join(legacyDir, 'instances-state.json'), old)
    await writeFile(path.join(legacyDir, 'SIM-001.json'), '{"chargePointId":"SIM-001"}')

    const store = new StateStore(stateDir, legacyDir)
    assert.equal(await store.load('instances-state.json'), old)
    assert.deepEqual(await readdir(legacyDir), ['SIM-001.json'])
    assert.equal(await readFile(path.join(stateDir, 'instances-state.json'), 'utf-8'), old)
  })

  test('never lets a legacy copy overwrite newer state', async () => {
    const store = new StateStore(stateDir, legacyDir)
    await store.save('instances-state.json', 'new')
    await writeFile(path.join(legacyDir, 'instances-state.json'), 'old')
    assert.equal(await store.load('instances-state.json'), 'new')
  })

  test('returns null when nothing was saved and round-trips a save', async () => {
    const store = new StateStore(stateDir, legacyDir)
    assert.equal(await store.load('device-config.json'), null)
    await store.save('device-config.json', '{"a":1}')
    assert.equal(await store.load('device-config.json'), '{"a":1}')
    await store.remove('device-config.json')
    assert.equal(await store.load('device-config.json'), null)
  })

  test('cannot be pointed outside its directory', async () => {
    const store = new StateStore(stateDir, legacyDir)
    await store.save('../../escape.json', 'x')
    assert.equal(await readFile(path.join(stateDir, 'escape.json'), 'utf-8'), 'x')
    await assert.rejects(store.save('..', 'x'))
  })

  test('atomic writes leave no temporary files behind', async () => {
    const file = path.join(stateDir, 'device-config.json')
    await writeFileAtomic(file, 'one')
    await writeFileAtomic(file, 'two')
    assert.equal(await readFile(file, 'utf-8'), 'two')
    assert.deepEqual(await readdir(stateDir), ['device-config.json'])
  })

  test('store files are reserved names, not user configs', () => {
    assert.equal(isStateFile('instances-state.json'), true)
    assert.equal(isStateFile('device-config.json'), true)
    assert.equal(isStateFile('SIM-001.json'), false)
  })
  test('with a cipher, secrets are never written in plain text and old plain files still load', async () => {
    // Stand-in for Electron safeStorage: reversible, and the plain text is not visible in the output.
    const cipher: StateCipher = {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(Buffer.from(plain, 'utf-8').map((byte) => byte ^ 0x5a)),
      decrypt: (encrypted) => Buffer.from(encrypted.map((byte) => byte ^ 0x5a)).toString('utf-8'),
    }
    const file = path.join(stateDir, 'instances-state.json')
    const plain = JSON.stringify({ state: { instances: { a: { config: { authPassword: 'unit-test-password-01' } } } } })
    await mkdir(stateDir, { recursive: true })
    await writeFile(file, plain)

    const store = new StateStore(stateDir, legacyDir, cipher)
    assert.equal(await store.load('instances-state.json'), plain)
    await store.save('instances-state.json', plain)
    const onDisk = await readFile(file, 'utf-8')
    assert.ok(onDisk.startsWith(ENCRYPTED_PREFIX))
    assert.equal(onDisk.includes('unit-test-password-01'), false)
    assert.equal(await store.load('instances-state.json'), plain)

    // Without the keyring an encrypted file is not readable, and the error says why.
    await assert.rejects(new StateStore(stateDir, legacyDir).load('instances-state.json'), /encrypted/)
  })
})
