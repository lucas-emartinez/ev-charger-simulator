/**
 * TC_E_08_CSMS — Stop transaction options - EnergyTransfer stopped - StopAuthorized
 * OCPP 2.0.1 Edition 4 Part 6, printed page 700. Use case E06(S6).
 * Before: State is StopAuthorized.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_08_CSMS',
  title: 'Stop transaction options - EnergyTransfer stopped - StopAuthorized',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'StopAuthorized',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest Ended / ChargingStateChanged / EVConnected / stoppedReason Local; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Ended',
        triggerReason: 'ChargingStateChanged',
        chargingState: 'EVConnected',
        stoppedReason: 'Local',
      })
    })
  },
})
