/**
 * TC_032_1_CSMS — Power failure boot charging point-configured to stop transaction(s)
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.11.1, Table 144, printed page 127.
 * Feature profile: Core. Before: reusable state Charging.
 *
 * "[Disconnect and reconnect the power of the Charge Point.]": the Test System closes the
 * connection, reconnects and boots. The Step 3 and Step 5 validations (Finishing for the connector
 * that had the transaction, Available for the others and connectorId 0, reason PowerLoss) are the
 * messages the Test System sends. The validation printed as "Step 2 (Message: BootNotification.req)
 * status is Accepted" is about the BootNotification.conf of step 2 and is asserted there.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_032_1_CSMS',
  title: 'Power failure boot charging point-configured to stop transaction(s)',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Charging',
  async run(t) {
    const transaction = t.station.ongoingTransaction(t.cfg.connectorId)
    t.assert(transaction !== undefined, 'The Charging state left a transaction on <Configured ConnectorId>')
    await t.step('1-2', '[Power disconnected and reconnected] BootNotification.req; BootNotification.conf', async () => {
      await t.station.disconnect()
      const reconnect = await t.station.connect()
      t.assert(reconnect.ok, 'The Central System must accept the reconnection of the Charge Point after the power failure', {
        expected: 'HTTP 101',
        received: reconnect.httpStatus ? `HTTP ${reconnect.httpStatus}` : reconnect.error,
      })
      const response = await t.station.boot()
      t.equal(response.status, 'Accepted', 'BootNotification.conf status')
    })
    await t.step('3-4', 'StatusNotification.req per connector and connectorId=0 (Finishing for the connector with the transaction, Available for the others); StatusNotification.conf', async () => {
      for (const id of [0, ...t.station.model.connectors.map((connector) => connector.id)]) {
        await t.station.statusNotification(id, id === transaction!.connectorId ? 'Finishing' : 'Available')
      }
    })
    await t.step('5-6', 'StopTransaction.req reason PowerLoss; StopTransaction.conf', () =>
      t.station.stopTransaction({ transactionId: transaction!.transactionId, reason: 'PowerLoss' }),
    )
  },
})
