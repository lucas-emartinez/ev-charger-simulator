/**
 * TC_J_07_CSMS — Sampled Meter Values - EventType Started - EVSE known
 * OCPP 2.0.1 Edition 4 Part 6, printed page 761. Use case J02. Requirement J02.FR.19.
 * Before: N/a (station Booted).
 * Step 1: reusable state EVConnectedPreSession whose TransactionEventRequest contains the
 * MeterValue field with sampledValue.context Transaction.Begin.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_J_07_CSMS',
  title: 'Sampled Meter Values - EventType Started - EVSE known',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step(1, 'Execute Reusable State EVConnectedPreSession with MeterValue (Transaction.Begin)', () =>
      t.state.evConnectedPreSession({ withMeterValue: true }),
    )
  },
})
