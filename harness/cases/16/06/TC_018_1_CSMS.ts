/**
 * TC_018_1_CSMS — Unlock Connector - With Charging Session (Not fixed cable)
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.6.3, Table 132, printed pages 119-120.
 * Feature profile: Core. Before: Reusable State Charging.
 *
 * The CSMS is asked to unlock `<Configured ConnectorId>` (where the transaction of Charging is
 * ongoing) through its operator unlock command. The Charge Point unlocks, reports Finishing and
 * stops the transaction with reason UnlockCommand. The energy register advances by one metering
 * interval before the stop so that meterStop > meterStart; no message is added to the script.
 * The script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_018_1_CSMS',
  title: 'Unlock Connector - With Charging Session (Not fixed cable)',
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
      action: 'UnlockConnector',
      trigger: () => t.csms.unlockConnector(connectorId),
      validate: (request) => t.equal(request.connectorId, connectorId, 'UnlockConnector.req connectorId (the connector of the ongoing transaction, as requested in the operator action)'),
      respond: { status: 'Unlocked' },
    })
    await t.step('3-4', 'StatusNotification.req Finishing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Finishing'))
    await t.step('5-6', 'StopTransaction.req reason UnlockCommand; StopTransaction.conf', () => t.station.stopTransaction({ transactionId: transaction.transactionId, reason: 'UnlockCommand' }))
    await t.step('7-8', '[EV driver unplugs the cable] StatusNotification.req Available; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Available'))
  },
})
