/**
 * TC_028_CSMS — Remote Stop Transaction – Rejected
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.9.2, Table 141, printed pages 125-126.
 * Feature profile: Core. Before: Reusable State Charging.
 *
 * "A RemoteStopTransaction.req ... when an unknown transactionId is given": while the transaction
 * of Charging is ongoing, the CSMS is asked through its operator remote stop to stop a
 * transactionId the Charge Point does not know (the ongoing one + 1 000 000). The Charge Point
 * rejects it. The script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_028_CSMS',
  title: 'Remote Stop Transaction – Rejected',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Charging',
  async run(t) {
    const transaction = t.station.ongoingTransaction(t.cfg.connectorId)
    if (!transaction) throw new Error('Reusable state Charging did not start a transaction')
    const unknown = transaction.transactionId + 1_000_000
    await t.csmsCall({
      step: '1-2',
      action: 'RemoteStopTransaction',
      trigger: () => t.csms.requestStopTransaction(String(unknown)),
      validate: (request) => t.equal(request.transactionId, unknown, 'RemoteStopTransaction.req transactionId (the unknown id the operator asked to stop)'),
      respond: { status: 'Rejected' },
    })
  },
})
