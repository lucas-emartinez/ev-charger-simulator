import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { buildAuthorize, buildTransactionEvent } from './outgoing'

describe('OCPP 2.0.1 simulator token identity', () => {
  test('uses the RFID token type for authorization and transaction start', () => {
    const authorize = buildAuthorize('SIM-LOCAL-001') as {
      idToken: { type: string }
    }
    const started = buildTransactionEvent('Started', 'Authorized', 0, 'TX-1', {
      evseId: 1,
      connectorId: 1,
      idTag: 'SIM-LOCAL-001',
    }) as {
      idToken: { type: string }
    }

    assert.equal(authorize.idToken.type, 'ISO14443')
    assert.equal(started.idToken.type, 'ISO14443')
  })
})
