/**
 * TC_007_CSMS — Regular Start Charging Session – Cached Id
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.3.1, Table 122, printed pages 110-111.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The Charge Point finds the idTag in its Authorization Cache, so it starts the transaction
 * without an Authorize.req. The cached idTag is `<Configured Valid IdTag>` (registered at the
 * CSMS as one of the operator's cards).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_007_CSMS',
  title: 'Regular Start Charging Session – Cached Id',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const connectorId = t.cfg.connectorId
    await t.step('1-2', '[EV driver plugs in the cable] StatusNotification.req Preparing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Preparing'))
    await t.step('3-4', '[EV driver presents identification] StartTransaction.req; StartTransaction.conf', async () => {
      const response = await t.station.startTransaction({ connectorId, idTag: t.cfg.validIdTag })
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'StartTransaction.conf idTagInfo.status')
    })
    await t.step('5-6', 'StatusNotification.req Charging; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Charging'))
  },
})
