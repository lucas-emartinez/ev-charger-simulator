/**
 * TC_004_2_CSMS — Regular Charging Session – Identification First - ConnectionTimeOut
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.2.3, Table 120, printed pages 108-109.
 * Feature profile: Core. Before: Reusable State Authorized.
 *
 * The Charge Point waits its own configured ConnectionTimeOut (configuration key, seconds) after
 * Preparing without a cable being plugged in, then reports the connector Available again. The
 * script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { getConfiguration16 } from '../../../src/station/model16.ts'

export default defineCase16({
  id: 'TC_004_2_CSMS',
  title: 'Regular Charging Session – Identification First - ConnectionTimeOut',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Authorized',
  timeoutMs: 180_000,
  async run(t) {
    const connectorId = t.cfg.connectorId
    const connectionTimeOutS = Number(getConfiguration16(t.station.model, 'ConnectionTimeOut'))
    await t.step('1-2', 'StatusNotification.req Preparing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Preparing'))
    await t.sleep(connectionTimeOutS * 1000)
    await t.step('3-4', '[After the configured connectionTimeOut has expired] StatusNotification.req Available; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Available'))
  },
})
