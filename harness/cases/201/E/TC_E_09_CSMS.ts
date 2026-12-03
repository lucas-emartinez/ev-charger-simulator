/**
 * TC_E_09_CSMS — Start transaction options - EVConnected
 * OCPP 2.0.1 Edition 4 Part 6, printed page 693. Use case E01(S2). Requirement E01.FR.02.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { connectorStatusAndEvent } from './helpers.ts'

export default defineCase({
  id: 'TC_E_09_CSMS',
  title: 'Start transaction options - EVConnected',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'StatusNotification Occupied + NotifyEvent AvailabilityState Occupied; CSMS responds accordingly', () =>
      connectorStatusAndEvent(t, 'Occupied'),
    )
    await t.step('3-4', 'TransactionEventRequest Started / CablePluggedIn / EVConnected; TransactionEventResponse', async () => {
      await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'CablePluggedIn',
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
        chargingState: 'EVConnected',
      })
    })
  },
})
