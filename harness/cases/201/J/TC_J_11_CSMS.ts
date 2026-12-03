/**
 * TC_J_11_CSMS — Sampled Meter Values - Signed
 * OCPP 2.0.1 Edition 4 Part 6, printed page 765. Use case J02. Requirement J02.FR.21.
 * Before: State is EnergyTransferStarted.
 * Step 1 is the reusable state EVDisconnected, whose Ended TransactionEventRequest must carry
 * MeterValue elements with context Sample.Periodic, the last one Transaction.End, each with a generated signedMeterValue.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { evDisconnectedWithMeterValues } from './_meter.ts'

export default defineCase({
  id: 'TC_J_11_CSMS',
  title: 'Sampled Meter Values - Signed',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.step(1, 'Execute Reusable State EVDisconnected with MeterValue (Sample.Periodic ... Transaction.End)', () =>
      evDisconnectedWithMeterValues(t, { context: 'Sample.Periodic', signed: true }),
    )
  },
})
