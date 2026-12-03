/**
 * TC_012_CSMS — Remote Stop Charging Session
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.4.4, Table 127, printed pages 114-116.
 * Feature profile: Core. Before: Reusable State Charging.
 *
 * Step 1 has no manual action printed; the CSMS is asked to stop the transaction started in
 * Charging through its operator remote stop. The script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_012_CSMS',
  title: 'Remote Stop Charging Session',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Charging',
  async run(t) {
    const connectorId = t.cfg.connectorId
    const transaction = t.station.ongoingTransaction(connectorId)
    if (!transaction) throw new Error('Reusable state Charging did not start a transaction')
    await t.sleep(t.cfg.transactionDurationMs)
    t.station.addEnergy(connectorId, t.cfg.energyPerIntervalWh)
    await t.csmsCall({
      step: '1-2',
      action: 'RemoteStopTransaction',
      trigger: () => t.csms.requestStopTransaction(String(transaction.transactionId)),
      // The operator asked to stop the ongoing transaction; a Charge Point rejects any other id.
      validate: (request) => t.equal(request.transactionId, transaction.transactionId, 'RemoteStopTransaction.req transactionId (the ongoing transaction, as requested in the operator action)'),
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'StopTransaction.req reason Remote; StopTransaction.conf', () => t.station.stopTransaction({ transactionId: transaction.transactionId, reason: 'Remote' }))
    await t.step('5-6', 'StatusNotification.req Finishing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Finishing'))
    await t.step('7-8', '[EV driver unplugs the cable] StatusNotification.req Available; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Available'))
  },
})
