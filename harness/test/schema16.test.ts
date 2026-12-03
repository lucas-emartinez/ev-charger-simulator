/**
 * OCPP 1.6 JSON schemas (schemas/16) through the same registry as 2.0.1. No backend needed.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { schemasFor } from '../src/schema/validator.ts'

test('the 1.6 registry knows the 28 core actions and the 11 security-whitepaper actions', () => {
  const registry = schemasFor('1.6')
  const actions = registry.listActions()
  for (const action of ['BootNotification', 'StartTransaction', 'StopTransaction', 'MeterValues', 'RemoteStartTransaction', 'GetConfiguration', 'SignCertificate', 'ExtendedTriggerMessage']) {
    assert.ok(registry.hasAction(action), action)
  }
  assert.equal(actions.length, 39)
  assert.equal(registry.hasAction('TransactionEvent'), false)
})

test('a valid StartTransaction.req passes and the 1.6 constraints are enforced', () => {
  const registry = schemasFor('1.6')
  assert.deepEqual(registry.validate('StartTransaction', 'Request', { connectorId: 1, idTag: 'ABC', meterStart: 0, timestamp: '2026-11-30T10:00:00Z' }), { ok: true, violations: [] })
  const long = registry.validate('StartTransaction', 'Request', { connectorId: 1, idTag: 'X'.repeat(21), meterStart: 0, timestamp: '2026-11-30T10:00:00Z' })
  assert.equal(long.ok, false)
  assert.equal(long.violations[0].keyword, 'maxLength')
  const missing = registry.validate('StartTransaction', 'Request', { connectorId: 1, idTag: 'ABC', timestamp: 'not-a-date' })
  assert.deepEqual(missing.violations.map((v) => v.keyword).sort(), ['format', 'required'])
})

test('1.6 responses are validated with their own schema (enum of RegistrationStatus)', () => {
  const registry = schemasFor('1.6')
  assert.equal(registry.validate('BootNotification', 'Response', { status: 'Accepted', currentTime: '2026-11-30T10:00:00Z', interval: 30 }).ok, true)
  const wrong = registry.validate('BootNotification', 'Response', { status: 'Ok', currentTime: '2026-11-30T10:00:00Z', interval: 30 })
  assert.equal(wrong.ok, false)
  assert.equal(wrong.violations[0].keyword, 'enum')
})

test('every 1.6 request and response schema compiles (local $ref of the security schemas included)', () => {
  const registry = schemasFor('1.6')
  for (const action of registry.listActions()) {
    for (const kind of ['Request', 'Response'] as const) {
      const result = registry.validate(action, kind, {})
      assert.ok(!result.violations.some((v) => v.keyword === 'schema'), `${action}${kind}`)
    }
  }
  const signed = registry.validate('SignedUpdateFirmware', 'Request', {
    retries: 1,
    requestId: 3,
    firmware: { location: 'https://fw.test/x.bin', retrieveDateTime: '2026-11-30T10:00:00Z', signingCertificate: 'PEM', signature: 'SIG' },
  })
  assert.deepEqual(signed, { ok: true, violations: [] })
})
