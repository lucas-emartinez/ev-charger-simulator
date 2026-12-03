/**
 * TC_037_3_CSMS — Offline Start Transaction - Invalid IdTag - StopTransactionOnInvalidId = true
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.12.2, Table 146, printed pages 128-129.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * While offline the EV driver starts a transaction with `<Configured Invalid IdTag>` (unknown to
 * the Central System); after the connection is restored the queued StartTransaction.req is sent
 * and must be answered Invalid. The Charge Point (StopTransactionOnInvalidId = true) then stops
 * the transaction. The Step 3, 5 and 7 validations (Charging, DeAuthorized, Finishing) are the
 * messages the Test System sends.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { offlineTime, removeConnectivity, restoreConnectivity } from './_offline.ts'

export default defineCase16({
  id: 'TC_037_3_CSMS',
  title: 'Offline Start Transaction - Invalid IdTag - StopTransactionOnInvalidId = true',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await removeConnectivity(t)
    const startedAt = await offlineTime(t)
    await restoreConnectivity(t)
    await t.step('1-2', 'Queued StartTransaction.req with <Configured Invalid IdTag>; StartTransaction.conf', async () => {
      const response = await t.station.startTransaction({ connectorId: t.cfg.connectorId, idTag: t.cfg.invalidIdTag, timestamp: startedAt })
      t.equal(t.get(response, 'idTagInfo.status'), 'Invalid', 'StartTransaction.conf idTagInfo.status')
    })
    await t.step('3-4', 'StatusNotification.req Charging; StatusNotification.conf', () => t.station.statusNotification(t.cfg.connectorId, 'Charging'))
    await t.step('5-6', 'StopTransaction.req reason DeAuthorized; StopTransaction.conf', () =>
      t.station.stopTransaction({ connectorId: t.cfg.connectorId, reason: 'DeAuthorized' }),
    )
    await t.step('7-8', 'StatusNotification.req Finishing; StatusNotification.conf', () => t.station.statusNotification(t.cfg.connectorId, 'Finishing'))
  },
})
