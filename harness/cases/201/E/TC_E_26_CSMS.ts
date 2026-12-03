/**
 * TC_E_26_CSMS — Disconnect cable on EV-side - Suspend transaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 705. Use case E10.
 * Before: State is EnergyTransferSuspended.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { connectorStatusAndEvent } from './helpers.ts'

export default defineCase({
  id: 'TC_E_26_CSMS',
  title: 'Disconnect cable on EV-side - Suspend transaction',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferSuspended',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest Updated / EVCommunicationLost / Idle; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'EVCommunicationLost', chargingState: 'Idle' })
    })
    await t.step('3-4', 'StatusNotification Available + NotifyEvent AvailabilityState Available; CSMS responds accordingly', () =>
      connectorStatusAndEvent(t, 'Available'),
    )
    await t.step('5-6', 'TransactionEventRequest Updated / CablePluggedIn / EVConnected; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'CablePluggedIn', chargingState: 'EVConnected' })
    })
    await t.step('7-8', 'TransactionEventRequest Updated / ChargingStateChanged / Charging; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'Charging' })
    })
  },
})
