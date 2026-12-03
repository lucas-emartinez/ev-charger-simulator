/**
 * TC_I_02_CSMS — Show EV Driver Final Total Cost After Charging
 * OCPP 2.0.1 Edition 4 Part 6, printed page 754. Use case I03. Requirement I03.FR.02.
 * Before: N/a (station Booted). Memory State: "CSMS is configured with a tariff which is
 * based on energy consumed": created and assigned to the charger through the operator REST
 * API (POST /tariffs, POST /tariffs/{id}/assign) before the scenario. If that cannot be done
 * the case is BLOCKED, since the precondition cannot be met.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_I_02_CSMS',
  title: 'Show EV Driver Final Total Cost After Charging',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.step('memory', 'CSMS is configured with a tariff based on energy consumed', async () => {
      const created = await t.csms.rest('POST', '/api/v1/tariffs', {
        name: `harness energy tariff ${t.station.id}`,
        currency: 'ARS',
        tariff_elements: [{ price_components: [{ type: 'ENERGY', price: 0.5, step_size: 1 }] }],
      })
      const tariffId = (created.body as { id?: string } | undefined)?.id
      if (!created.ok || !tariffId) t.blocked('energy-based tariff', `POST /api/v1/tariffs answered HTTP ${created.status} ${JSON.stringify(created.body)}`)
      const assigned = await t.csms.rest('POST', `/api/v1/tariffs/${tariffId}/assign`, { charger_id: t.csms.station.chargerId })
      if (!assigned.ok) t.blocked('assign an energy-based tariff to the charger', `POST /api/v1/tariffs/${tariffId}/assign answered HTTP ${assigned.status} ${JSON.stringify(assigned.body)}`)
    })
    // Meter register: 1000 Wh at the start (sampledValue[0].value 1000), 6000 Wh at the end.
    t.station.model.meterWh.set(t.cfg.evseId, 1000)
    await t.step(1, 'Execute Reusable State EVConnectedPreSession with MeterValue (value 1000, Transaction.Begin)', () =>
      t.state.evConnectedPreSession({ withMeterValue: true }),
    )
    await t.step(2, 'Execute Reusable State Authorized', () => t.state.authorized())
    t.state.current = 'Authorized' // Authorized and EVConnected
    await t.step(3, 'Execute Reusable State EnergyTransferStarted', () => t.state.energyTransferStarted())
    await t.step(4, 'Execute Reusable State StopAuthorized', () => t.state.stopAuthorized())
    await t.step(5, 'Execute Reusable State EVConnectedPostSession', () => t.state.evConnectedPostSession())
    await t.step('6-7', 'StatusNotification Available for the configured connector; CSMS responds accordingly', () =>
      t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Available'),
    )
    t.station.model.meterWh.set(t.cfg.evseId, 6000)
    const response = await t.step('8-9', 'TransactionEventRequest EVCommunicationLost / Ended / Idle / EVDisconnected with Transaction.End 6000; TransactionEventResponse', () =>
      t.station.transactionEvent({
        eventType: 'Ended',
        triggerReason: 'EVCommunicationLost',
        chargingState: 'Idle',
        stoppedReason: 'EVDisconnected',
        meterValue: [t.station.sampledMeterValue(t.cfg.evseId, 'Transaction.End')],
      }),
    )
    t.present(response.totalCost, 'TransactionEventResponse.totalCost')
  },
})
