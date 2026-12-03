/**
 * TC_037_1_CSMS — Offline Start Transaction - Valid IdTag
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.12.1, Table 145, printed page 128.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * While offline the EV driver starts a transaction with `<Configured Valid IdTag>`; after the
 * connection is restored the queued StartTransaction.req (with the time it started) is sent. The
 * Step 3 validation (status Charging) is the message the Test System sends.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { offlineTime, removeConnectivity, restoreConnectivity } from './_offline.ts'

export default defineCase16({
  id: 'TC_037_1_CSMS',
  title: 'Offline Start Transaction - Valid IdTag',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await removeConnectivity(t)
    const startedAt = await offlineTime(t)
    await restoreConnectivity(t)
    await t.step('1-2', 'Queued StartTransaction.req with <Configured Valid IdTag>; StartTransaction.conf', async () => {
      const response = await t.station.startTransaction({ connectorId: t.cfg.connectorId, idTag: t.cfg.validIdTag, timestamp: startedAt })
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'StartTransaction.conf idTagInfo.status')
    })
    await t.step('3-4', 'StatusNotification.req Charging; StatusNotification.conf', () => t.station.statusNotification(t.cfg.connectorId, 'Charging'))
  },
})
