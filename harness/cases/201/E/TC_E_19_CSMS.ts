/**
 * TC_E_19_CSMS — Stop transaction options - ParkingBayUnoccupied
 * OCPP 2.0.1 Edition 4 Part 6, printed page 704. Use case E06(S1).
 * Before: State is EVDisconnected, i.e. the transaction already ended in the state; the script
 * then sends one more TransactionEvent Ended (EVDeparted) for that same transaction, so the
 * transactionId is passed explicitly and seqNo continues the sequence.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { lastTransactionId } from './helpers.ts'

export default defineCase({
  id: 'TC_E_19_CSMS',
  title: 'Stop transaction options - ParkingBayUnoccupied',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVDisconnected',
  async run(t) {
    const transactionId = lastTransactionId(t)
    await t.step('1-2', 'TransactionEventRequest Ended / EVDeparted / stoppedReason Local; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'EVDeparted', stoppedReason: 'Local', transactionId })
    })
  },
})
