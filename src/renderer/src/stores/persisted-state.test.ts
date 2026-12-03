import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { ChargerConfig } from '../types/charger'
import { basicAuthKeyChange } from '../protocol/auth-key'
import {
  createStateStorage,
  mergeConfigKeys,
  mergeDeviceVariables,
  normalizeChargerConfig,
} from './persisted-state'

const defaults: ChargerConfig = {
  chargePointId: 'SIM-001', vendor: 'EVChargerSim', model: 'Simulator V2', serialNumber: 'SIM-V2-001',
  firmwareVersion: '1.0.0', chargerType: 'AC_DC',
  evses: [{ id: 1, connectors: [{ id: 1, type: 'sType2', maxPowerKw: 22, maxVoltage: 400, maxAmperage: 32, phaseConfig: { count: 3 } }] }],
  serverUrl: 'ws://localhost:9000', ocppVersion: '2.0.1', authUsername: '', authPassword: '',
  isAuthKeyHex: false, securityProfile: 1, heartbeatIntervalSec: 30, meterValueIntervalSec: 30,
  requestTimeoutMs: 30000, autoBootOnConnect: true, autoReconnect: true, reconnectDelayMs: 5000,
}

describe('saved charger configs', () => {
  test('keep what the user set and get defaults for fields added later', () => {
    const saved = { chargePointId: 'CP-77', authPassword: 'secret', evses: defaults.evses } as Partial<ChargerConfig>
    delete (saved as Record<string, unknown>).autoReconnect
    const config = normalizeChargerConfig(saved, defaults)
    assert.equal(config.chargePointId, 'CP-77')
    assert.equal(config.authPassword, 'secret')
    assert.equal(config.autoReconnect, true)
  })

  test('a saved connector above its rating is brought back to it', () => {
    const saved = {
      ...defaults,
      evses: [{ id: 1, connectors: [{ ...defaults.evses[0].connectors[0], maxPowerKw: 300 }] }],
    }
    assert.equal(normalizeChargerConfig(saved, defaults).evses[0].connectors[0].maxPowerKw, 22.17)
  })

  test('garbage falls back to defaults instead of crashing', () => {
    assert.deepEqual(normalizeChargerConfig(undefined, defaults), defaults)
    assert.deepEqual(normalizeChargerConfig({ evses: 'x' as never }, defaults).evses, defaults.evses)
  })
})

describe('saved OCPP configuration', () => {
  const keys = [
    { key: 'HeartbeatInterval', value: '30', readonly: false },
    { key: 'AuthorizationKey', value: '', readonly: false },
    { key: 'NumberOfConnectors', value: '2', readonly: true },
  ]

  test('1.6 keys the CSMS changed survive, readonly comes from the defaults, custom keys are kept', () => {
    const merged = mergeConfigKeys(keys, [
      { key: 'HeartbeatInterval', value: '120', readonly: false },
      { key: 'AuthorizationKey', value: 'abcd', readonly: false },
      { key: 'NumberOfConnectors', value: '2', readonly: false },
      { key: 'VendorKey', value: 'x', readonly: false },
    ])
    assert.deepEqual(merged, [
      { key: 'HeartbeatInterval', value: '120', readonly: false },
      { key: 'AuthorizationKey', value: 'abcd', readonly: false },
      { key: 'NumberOfConnectors', value: '2', readonly: true },
      { key: 'VendorKey', value: 'x', readonly: false },
    ])
    assert.deepEqual(mergeConfigKeys(keys, undefined), keys)
  })

  test('a readonly 1.6 key takes the current default value, not an old saved one', () => {
    const merged = mergeConfigKeys(
      [{ key: 'SupportedFeatureProfiles', value: 'Core,SmartCharging,Reservation', readonly: true }],
      [{ key: 'SupportedFeatureProfiles', value: 'Core', readonly: true }],
    )
    assert.deepEqual(merged, [{ key: 'SupportedFeatureProfiles', value: 'Core,SmartCharging,Reservation', readonly: true }])
  })

  test('a ReadOnly 2.x variable takes the current default, except preset values the simulator sets', () => {
    const vars = [
      { component: 'FirmwareCtrlr', variable: 'FirmwareVersion', value: '2.0.0', mutability: 'ReadOnly' as const, type: 'string' as const },
      { component: 'ChargingStation', variable: 'VendorName', value: 'EVChargerSim', mutability: 'ReadOnly' as const, type: 'string' as const },
      { component: 'OCPPCommCtrlr', variable: 'HeartbeatInterval', value: '30', mutability: 'ReadWrite' as const, type: 'integer' as const },
    ]
    const merged = mergeDeviceVariables(vars, [
      { component: 'FirmwareCtrlr', variable: 'FirmwareVersion', value: '1.0.0' },
      { component: 'ChargingStation', variable: 'VendorName', value: 'ABB' },
      { component: 'OCPPCommCtrlr', variable: 'HeartbeatInterval', value: '90' },
    ])
    assert.deepEqual(merged.map((v) => v.value), ['2.0.0', 'ABB', '90'])
  })

  test('2.x variables keep their saved values except live clock values', () => {
    const vars = [
      { component: 'SecurityCtrlr', variable: 'BasicAuthPassword', value: '', mutability: 'WriteOnly' as const, type: 'string' as const },
      { component: 'ClockCtrlr', variable: 'DateTime', value: 'now', mutability: 'ReadOnly' as const, type: 'string' as const },
    ]
    const merged = mergeDeviceVariables(vars, [
      { component: 'SecurityCtrlr', variable: 'BasicAuthPassword', value: 'new-pass', mutability: 'ReadWrite' },
      { component: 'ClockCtrlr', variable: 'DateTime', value: '2020-01-01T00:00:00Z' },
    ])
    assert.equal(merged[0].value, 'new-pass')
    assert.equal(merged[0].mutability, 'WriteOnly')
    assert.equal(merged[1].value, 'now')
  })
})

describe('state storage', () => {
  function fakeApi() {
    const files = new Map<string, string>()
    return {
      files,
      api: {
        load: async (name: string) => ({ success: true, data: files.get(name) ?? null }),
        save: async (name: string, data: string) => { files.set(name, data); return { success: true } },
        remove: async (name: string) => { files.delete(name); return { success: true } },
      },
    }
  }

  test('round-trips through the main process', async () => {
    const { api } = fakeApi()
    const storage = createStateStorage<{ a: number }>(() => api)
    await storage.setItem('x.json', { state: { a: 1 }, version: 1 })
    assert.deepEqual(await storage.getItem('x.json'), { state: { a: 1 }, version: 1 })
  })

  test('copies an unreadable file aside instead of losing it', async () => {
    const { api, files } = fakeApi()
    files.set('x.json', '{broken')
    const storage = createStateStorage<{ a: number }>(() => api)
    assert.equal(await storage.getItem('x.json'), null)
    const backup = [...files.keys()].find((k) => k.startsWith('x.json.unreadable-'))
    assert.ok(backup)
    assert.equal(files.get(backup!), '{broken')
  })

  test('a file that exists but cannot be read is never overwritten by defaults', async () => {
    const { api, files } = fakeApi()
    files.set('x.json', '{"state":{"a":42},"version":1}')
    let readable = false
    const failing = {
      ...api,
      load: async (name: string) => readable
        ? api.load(name)
        : { success: false, error: 'EACCES: permission denied' },
    }
    const storage = createStateStorage<{ a: number }>(() => failing)
    const originalError = console.error
    console.error = () => {}
    try {
      assert.equal(await storage.getItem('x.json'), null)
    } finally {
      console.error = originalError
    }
    await storage.setItem('x.json', { state: { a: 0 }, version: 1 })
    await storage.removeItem('x.json')
    assert.equal(files.get('x.json'), '{"state":{"a":42},"version":1}')

    readable = true
    assert.deepEqual(await storage.getItem('x.json'), { state: { a: 42 }, version: 1 })
    await storage.setItem('x.json', { state: { a: 7 }, version: 1 })
    assert.equal(files.get('x.json'), '{"state":{"a":7},"version":1}')
  })

  test('works without the Electron bridge', async () => {
    const storage = createStateStorage<{ a: number }>(() => null)
    assert.equal(await storage.getItem('x.json'), null)
    await storage.setItem('x.json', { state: { a: 1 }, version: 1 })
  })
})

describe('basic-auth key changes from the CSMS', () => {
  test('are picked up from 1.6 ChangeConfiguration and 2.0.1 SetVariables', () => {
    assert.equal(basicAuthKeyChange({ type: 'CONFIG_CHANGED', data: { key: 'AuthorizationKey', value: 'k1' } }), 'k1')
    assert.equal(basicAuthKeyChange({ type: 'CONFIG_CHANGED', data: { key: 'HeartbeatInterval', value: '5' } }), null)
    assert.equal(basicAuthKeyChange({
      type: 'SET_VARIABLES',
      data: { setVariableData: [{ component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' }, attributeValue: 'k2' }] },
    }), 'k2')
    assert.equal(basicAuthKeyChange({ type: 'SET_VARIABLES', data: { setVariableData: [] } }), null)
  })
})
