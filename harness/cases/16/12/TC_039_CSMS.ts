/**
 * TC_039_CSMS — Offline Transaction
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.12.3, Table 147, printed page 129.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * While offline the EV driver starts (with `<Configured Valid IdTag>`) and stops a transaction and
 * unplugs; after the connection is restored the queued StartTransaction.req and StopTransaction.req
 * (with the times they happened) are sent. The Step 3 validation (reason Local) is the message the
 * Test System sends.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { offlineTime, removeConnectivity, restoreConnectivity } from './_offline.ts'

export default defineCase16({
  id: 'TC_039_CSMS',
  title: 'Offline Transaction',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await removeConnectivity(t)
    const startedAt = await offlineTime(t)
    t.station.addEnergy(t.cfg.connectorId, t.cfg.energyPerIntervalWh)
    const stoppedAt = await offlineTime(t)
    await restoreConnectivity(t)
    await t.step('1-2', 'Queued StartTransaction.req with <Configured Valid IdTag>; StartTransaction.conf', async () => {
      const response = await t.station.startTransaction({ connectorId: t.cfg.connectorId, idTag: t.cfg.validIdTag, timestamp: startedAt, meterStart: 0 })
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'StartTransaction.conf idTagInfo.status')
    })
    await t.step('3-4', 'Queued StopTransaction.req reason Local; StopTransaction.conf', () =>
      t.station.stopTransaction({ connectorId: t.cfg.connectorId, reason: 'Local', timestamp: stoppedAt }),
    )
  },
})
