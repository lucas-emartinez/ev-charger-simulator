/**
 * TC_005_1_CSMS — EV Side Disconnected - StopTransactionOnEVSideDisconnect = true -
 * UnlockConnectorOnEVSideDisconnect = true
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.2.4, Table 121, printed pages 109-110.
 * Feature profile: Core. Before: Reusable State Charging.
 *
 * The local transaction started in Charging is stopped by the Charge Point. The energy register
 * advances by one metering interval before the stop so that meterStop > meterStart, as on a real
 * meter; no message is added to the script.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_005_1_CSMS',
  title: 'EV Side Disconnected - StopTransactionOnEVSideDisconnect = true - UnlockConnectorOnEVSideDisconnect = true',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Charging',
  async run(t) {
    const connectorId = t.cfg.connectorId
    await t.sleep(t.cfg.transactionDurationMs)
    t.station.addEnergy(connectorId, t.cfg.energyPerIntervalWh)
    await t.step('1-2', '[EV driver disconnects cable on EV side] StatusNotification.req SuspendedEV; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'SuspendedEV'))
    await t.step('3-4', 'StopTransaction.req reason EVDisconnected; StopTransaction.conf', () => t.station.stopTransaction({ connectorId, reason: 'EVDisconnected' }))
    await t.step('5-6', 'StatusNotification.req Finishing; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Finishing'))
    await t.step('7-8', '[EV driver unplugs the cable from the Charge Point] StatusNotification.req Available; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Available'))
  },
})
