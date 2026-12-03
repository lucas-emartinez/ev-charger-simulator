/**
 * TC_E_22_CSMS — Stop transaction options - EnergyTransfer stopped - SuspendedEV
 * OCPP 2.0.1 Edition 4 Part 6, printed page 703. Use case E06(S6).
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_22_CSMS',
  title: 'Stop transaction options - EnergyTransfer stopped - SuspendedEV',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest Ended / ChargingStateChanged / SuspendedEV / stoppedReason StoppedByEV; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Ended',
        triggerReason: 'ChargingStateChanged',
        chargingState: 'SuspendedEV',
        stoppedReason: 'StoppedByEV',
      })
    })
  },
})
