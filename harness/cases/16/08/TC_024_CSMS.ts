/**
 * TC_024_CSMS — Start Charging Session Lock Failure
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.8.4, Table 139, printed pages 124-125.
 * Feature profile: Core. Before: Reusable State Authorized.
 *
 * After Preparing, the cable is plugged in but the connector cannot be locked: the Charge Point
 * reports Faulted with errorCode ConnectorLockFailure. The script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_024_CSMS',
  title: 'Start Charging Session Lock Failure',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Authorized',
  async run(t) {
    const connectorId = t.cfg.connectorId
    await t.step('1-2', 'StatusNotification.req Preparing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Preparing'))
    await t.step('3-4', '[EV driver plugs in the cable] StatusNotification.req Faulted, errorCode ConnectorLockFailure; StatusNotification.conf', () =>
      t.station.statusNotification(connectorId, 'Faulted', { errorCode: 'ConnectorLockFailure' }),
    )
  },
})
