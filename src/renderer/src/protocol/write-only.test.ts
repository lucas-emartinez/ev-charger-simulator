import assert from 'node:assert/strict'
import { afterEach, describe, test } from 'node:test'

import { ChargingProfileRegistry } from '../stores/charging-profile-store'
import { useDeviceConfigStore } from '../stores/device-config-store'
import type { ProtocolContext } from './base'
import { handleV16IncomingCall } from './v16/incoming'
import { buildReportData, handleV201IncomingCall } from './v201/incoming'

const ctx: ProtocolContext = {
  profiles: new ChargingProfileRegistry(),
  ratedPowerKw: () => 22,
  activeTransactionId: () => null,
}

afterEach(() => useDeviceConfigStore.getState().initDefaults())

describe('write-only secrets are never read back', () => {
  test('OCPP 1.6 GetConfiguration lists AuthorizationKey without its value', () => {
    handleV16IncomingCall('ChangeConfiguration', { key: 'AuthorizationKey', value: '0123456789abcdef0123456789abcdef01234567' }, ctx)
    const all = handleV16IncomingCall('GetConfiguration', {}, ctx).response.configurationKey as Array<Record<string, unknown>>
    const entry = all.find((k) => k.key === 'AuthorizationKey')
    assert.ok(entry)
    assert.equal('value' in entry!, false)
    const one = handleV16IncomingCall('GetConfiguration', { key: ['AuthorizationKey', 'HeartbeatInterval'] }, ctx)
      .response.configurationKey as Array<Record<string, unknown>>
    assert.deepEqual(one[0], { key: 'AuthorizationKey', readonly: false })
    assert.equal(one[1].value, '30')
  })

  test('OCPP 2.0.1 GetVariables rejects reading BasicAuthPassword', () => {
    handleV201IncomingCall('SetVariables', {
      setVariableData: [{ component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' }, attributeValue: 'secret' }],
    }, ctx)
    const result = handleV201IncomingCall('GetVariables', {
      getVariableData: [{ component: { name: 'SecurityCtrlr' }, variable: { name: 'BasicAuthPassword' } }],
    }, ctx).response.getVariableResult as Array<Record<string, unknown>>
    assert.equal(result[0].attributeStatus, 'Rejected')
    assert.equal('attributeValue' in result[0], false)
  })

  test('the base report omits write-only values', () => {
    useDeviceConfigStore.getState().setVariable('SecurityCtrlr', 'BasicAuthPassword', 'secret')
    const report = buildReportData(useDeviceConfigStore.getState().getAllVariables())
    assert.equal(JSON.stringify(report).includes('secret'), false)
    const entry = report.find((r) => (r.variable as { name: string }).name === 'BasicAuthPassword')
    assert.deepEqual(entry?.variableAttribute, [{ mutability: 'WriteOnly' }])
  })
})
