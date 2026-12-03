/**
 * TC_E_38_CSMS — Local start transaction - EV not ready
 * OCPP 2.0.1 Edition 4 Part 6, printed page 698. Use case E03.
 * Before: State is Authorized.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_38_CSMS',
  title: 'Local start transaction - EV not ready',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Authorized',
  async run(t) {
    await t.step(1, 'Execute Reusable State EVConnectedPreSession', () => t.state.evConnectedPreSession())
    await t.step('2-3', 'TransactionEventRequest Updated / ChargingStateChanged / SuspendedEV; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'SuspendedEV' })
    })
  },
})
