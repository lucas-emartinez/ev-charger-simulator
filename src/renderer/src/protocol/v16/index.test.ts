import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { ChargingProfileRegistry } from '../../stores/charging-profile-store'
import { V16ProtocolHandler, v16WireConnectorId } from './index'

const handler = new V16ProtocolHandler({
  profiles: new ChargingProfileRegistry(),
  ratedPowerKw: () => 22,
  activeTransactionId: () => null,
})
const metrics = { powerKw: 11, energyWh: 1000, soc: 50, voltage: 400, current: 16, temperature: 25 }

describe('OCPP 1.6 connector numbering', () => {
  test('EVSE n is connector n on the wire even though its connector id is 1', () => {
    assert.equal(v16WireConnectorId(2, 1), 2)
    assert.equal(v16WireConnectorId(0, 0), 0)
    assert.equal(handler.buildStatusNotification(2, 1, 'Charging').connectorId, 2)
    assert.equal(handler.buildStartTransaction(2, 1, 'TAG', 0).connectorId, 2)
    assert.equal(handler.buildMeterValues(2, 1, metrics, 7).connectorId, 2)
    assert.equal(handler.buildTransactionEventUpdated(2, 1, metrics, '7', 1).connectorId, 2)
  })

  test('EVSE 1 keeps connector 1', () => {
    assert.equal(handler.buildStatusNotification(1, 1, 'Available').connectorId, 1)
  })
})
