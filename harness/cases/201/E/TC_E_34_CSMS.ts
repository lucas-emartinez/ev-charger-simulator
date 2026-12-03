/**
 * TC_E_34_CSMS — Check Transaction status - Without transactionId - without message in queue
 * OCPP 2.0.1 Edition 4 Part 6, printed page 711. Use case E14.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 *
 * The script has no manual action: the reference CSMS never sends GetTransactionStatusRequest on its
 * own, so the operator protocol control (`sendAction`, no transactionId) triggers it; the
 * request is validated as scripted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_34_CSMS',
  title: 'Check Transaction status - Without transactionId - without message in queue',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetTransactionStatus',
      trigger: () => t.csms.sendAction('GetTransactionStatus', {}),
      validate: (request) => {
        t.absent(request.transactionId, 'GetTransactionStatusRequest.transactionId')
      },
      // ongoingIndicator omitted, messagesInQueue false.
      respond: { messagesInQueue: false },
    })
  },
})
