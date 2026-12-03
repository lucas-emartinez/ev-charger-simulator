import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { ChargerConfig } from '@/types/charger'
import { buildBootNotification } from './outgoing'

const base = {
  chargePointId: 'EVSIM-001',
  vendor: 'EVChargerSim',
  model: 'Simulator V2',
  serialNumber: 'SN-0001',
  firmwareVersion: '1.0.0',
} as unknown as ChargerConfig

test('a short identity is sent as the charge box serial number', () => {
  assert.deepEqual(buildBootNotification(base), {
    chargePointVendor: 'EVChargerSim',
    chargePointModel: 'Simulator V2',
    chargeBoxSerialNumber: 'EVSIM-001',
    chargePointSerialNumber: 'SN-0001',
    firmwareVersion: '1.0.0',
  })
})

test('an identity longer than 25 characters is left out instead of breaking the schema', () => {
  const boot = buildBootNotification({ ...base, chargePointId: 'CHG-' + '0'.repeat(32) })
  assert.equal('chargeBoxSerialNumber' in boot, false)
})

test('every string respects its OCPP 1.6 maximum length and empty optionals are omitted', () => {
  const boot = buildBootNotification({
    ...base,
    vendor: 'V'.repeat(40),
    model: 'M'.repeat(40),
    serialNumber: '',
    firmwareVersion: 'F'.repeat(80),
    meterType: 'T'.repeat(40),
    iccid: 'I'.repeat(40),
  } as unknown as ChargerConfig) as Record<string, string>
  assert.equal(boot.chargePointVendor.length, 20)
  assert.equal(boot.chargePointModel.length, 20)
  assert.equal(boot.firmwareVersion.length, 50)
  assert.equal(boot.meterType.length, 25)
  assert.equal(boot.iccid.length, 20)
  assert.equal('chargePointSerialNumber' in boot, false)
  assert.equal('imsi' in boot, false)
})
