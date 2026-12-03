/**
 * TC_P_03_CSMS — CustomData - Receive custom data
 * OCPP 2.0.1 Edition 4 Part 6, printed page 902. No use case. Tool validations: N/a (the CSMS
 * must answer both messages; the engine validates each response against the official schema).
 * Official Before is N/a; the station is Booted first (a CSMS only accepts traffic from a booted station).
 */
import { defineCase } from '../../../src/dsl/define.ts'

const customData = { vendorId: 'OcppHarnessConformance', note: 'custom data' }

export default defineCase({
  id: 'TC_P_03_CSMS',
  title: 'CustomData - Receive custom data',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'StatusNotificationRequest with customData; StatusNotificationResponse', async () => {
      await t.station.send('StatusNotification', {
        timestamp: new Date().toISOString(),
        connectorStatus: 'Available',
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
        customData,
      })
    })
    await t.step('3-4', 'TransactionEventRequest with customData and transactionInfo.customData; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'CablePluggedIn',
        chargingState: 'EVConnected',
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
        transactionInfo: { customData },
        extra: { customData },
      })
    })
  },
})
