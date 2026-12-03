/**
 * TC_J_04_CSMS — Clock-aligned Meter Values - Signed
 * OCPP 2.0.1 Edition 4 Part 6, printed page 760. Use case J01. Requirement J01.FR.21.
 * Before: State is EnergyTransferStarted.
 * Step 1 is the reusable state EVDisconnected, whose Ended TransactionEventRequest must carry
 * MeterValue elements with context Sample.Clock, the last one Transaction.End, each with a generated signedMeterValue.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { evDisconnectedWithMeterValues } from './_meter.ts'

export default defineCase({
  id: 'TC_J_04_CSMS',
  title: 'Clock-aligned Meter Values - Signed',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.step(1, 'Execute Reusable State EVDisconnected with MeterValue (Sample.Clock ... Transaction.End)', () =>
      evDisconnectedWithMeterValues(t, { context: 'Sample.Clock', signed: true }),
    )
  },
})
