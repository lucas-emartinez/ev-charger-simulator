/**
 * TC_E_17_CSMS — Stop transaction options - Deauthorized - EV side disconnect
 * OCPP 2.0.1 Edition 4 Part 6, printed page 702. Use case E06(S3).
 * Before: State is EnergyTransferSuspended.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_17_CSMS',
  title: 'Stop transaction options - Deauthorized - EV side disconnect',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferSuspended',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest Ended / EVCommunicationLost / Idle / stoppedReason EVDisconnected; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Ended',
        triggerReason: 'EVCommunicationLost',
        chargingState: 'Idle',
        stoppedReason: 'EVDisconnected',
      })
    })
  },
})
