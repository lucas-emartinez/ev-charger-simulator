/**
 * TC_E_21_CSMS — Stop transaction options - StopAuthorized - Remote
 * OCPP 2.0.1 Edition 4 Part 6, printed page 692. Use cases E06(S3) AND F03.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_21_CSMS',
  title: 'Stop transaction options - StopAuthorized - Remote',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('Reusable state EnergyTransferStarted did not start a transaction')
    await t.csmsCall({
      step: '1-2',
      action: 'RequestStopTransaction',
      // Manual action: "Trigger the CSMS to request the Charging Station to stop the ongoing transaction".
      trigger: () => t.csms.requestStopTransaction(transaction.id),
      validate: (request) => {
        t.equal(request.transactionId, transaction.id, 'RequestStopTransactionRequest.transactionId (the transactionId provided in the before state)')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'TransactionEventRequest Ended / RemoteStop / stoppedReason Remote; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'RemoteStop', stoppedReason: 'Remote' })
    })
  },
})
