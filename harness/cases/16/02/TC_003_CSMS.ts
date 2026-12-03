/**
 * TC_003_CSMS — Regular Charging Session - Plugin First
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.2.1, Table 118, printed pages 107-108.
 * Feature profile: Core. Before: n/a. The general pre-conditions of section 1.3 require the
 * Charge Point to be Accepted and connected, so the case starts from Booted.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_003_CSMS',
  title: 'Regular Charging Session - Plugin First',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const connectorId = t.cfg.connectorId
    await t.step('1-2', '[EV driver plugs in the cable] StatusNotification.req Preparing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Preparing'))
    await t.step('3-4', '[EV driver presents identification] Authorize.req; Authorize.conf', async () => {
      const response = await t.station.authorize(t.cfg.validIdTag)
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'Authorize.conf idTagInfo.status')
    })
    await t.step('5-6', 'StartTransaction.req; StartTransaction.conf', async () => {
      const response = await t.station.startTransaction({ connectorId, idTag: t.cfg.validIdTag })
      t.equal(t.get(response, 'idTagInfo.status'), 'Accepted', 'StartTransaction.conf idTagInfo.status')
    })
    await t.step('7-8', 'StatusNotification.req Charging; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Charging'))
  },
})
