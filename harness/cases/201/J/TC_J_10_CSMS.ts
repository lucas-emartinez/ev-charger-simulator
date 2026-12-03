/**
 * TC_J_10_CSMS — Sampled Meter Values - EventType Ended
 * OCPP 2.0.1 Edition 4 Part 6, printed page 764. Use case J02. Requirement J02.FR.19.
 * Before: State is EnergyTransferStarted.
 * Step 1 is the reusable state EVDisconnected, whose Ended TransactionEventRequest must carry
 * MeterValue elements with context Sample.Periodic, the last one Transaction.End.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { evDisconnectedWithMeterValues } from './_meter.ts'

export default defineCase({
  id: 'TC_J_10_CSMS',
  title: 'Sampled Meter Values - EventType Ended',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.step(1, 'Execute Reusable State EVDisconnected with MeterValue (Sample.Periodic ... Transaction.End)', () =>
      evDisconnectedWithMeterValues(t, { context: 'Sample.Periodic', signed: false }),
    )
  },
})
