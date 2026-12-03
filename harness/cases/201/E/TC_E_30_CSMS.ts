/**
 * TC_E_30_CSMS — Check Transaction status - Transaction with id ongoing - without message in queue
 * OCPP 2.0.1 Edition 4 Part 6, printed page 707. Use case E14.
 * Before: State is EnergyTransferStarted.
 *
 * The script has no manual action: the reference CSMS never sends GetTransactionStatusRequest on its
 * own, so the operator protocol control (`sendAction`) triggers it; the request is validated
 * as scripted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_30_CSMS',
  title: 'Check Transaction status - Transaction with id ongoing - without message in queue',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const transaction = t.station.ongoingTransaction(t.cfg.evseId)
    if (!transaction) throw new Error('Reusable state EnergyTransferStarted did not start a transaction')
    await t.csmsCall({
      step: '1-2',
      action: 'GetTransactionStatus',
      trigger: () => t.csms.sendAction('GetTransactionStatus', { transactionId: transaction.id }),
      match: (request) => request.transactionId === transaction.id,
      validate: (request) => {
        t.equal(request.transactionId, transaction.id, 'GetTransactionStatusRequest.transactionId (the transactionId generated in the before state)')
      },
      respond: { ongoingIndicator: true, messagesInQueue: false },
    })
  },
})
