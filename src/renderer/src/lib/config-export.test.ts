import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { ChargerConfig } from '../types/charger'
import { configForFile, configFromFile } from './config-export'

const config = { chargePointId: 'SIM-001', authPassword: 'unit-test-password-01' } as unknown as ChargerConfig

describe('config files', () => {
  test('a saved or exported config never contains the Basic Auth password', () => {
    const text = JSON.stringify(configForFile(config))
    assert.equal(text.includes('unit-test-password-01'), false)
    assert.equal(JSON.parse(text).authPasswordOmitted, true)
    assert.equal(JSON.parse(text).chargePointId, 'SIM-001')
  })

  test('loading a file without a password keeps the one already set', () => {
    const loaded = configFromFile(JSON.parse(JSON.stringify(configForFile(config))))
    assert.equal('authPassword' in loaded, false)
    assert.equal('authPasswordOmitted' in loaded, false)
    assert.equal(loaded.chargePointId, 'SIM-001')
  })
})
