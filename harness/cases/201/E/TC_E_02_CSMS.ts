/**
 * TC_E_02_CSMS — Start transaction options - EnergyTransfer
 * OCPP 2.0.1 Edition 4 Part 6, printed page 684. Use case E01(S6). Requirement E01.FR.06.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { connectorStatusAndEvent } from './helpers.ts'

export default defineCase({
  id: 'TC_E_02_CSMS',
  title: 'Start transaction options - EnergyTransfer',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'AuthorizeRequest with the configured valid idToken; AuthorizeResponse', async () => {
      const response = await t.station.authorize(t.cfg.validIdToken)
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'AuthorizeResponse.idTokenInfo.status')
    })
    await t.step('3-4', 'StatusNotification Occupied + NotifyEvent AvailabilityState Occupied; CSMS responds accordingly', () =>
      connectorStatusAndEvent(t, 'Occupied'),
    )
    await t.step('5-6', 'TransactionEventRequest Started / ChargingStateChanged / Charging with idToken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'ChargingStateChanged',
        idToken: t.cfg.validIdToken,
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
        chargingState: 'Charging',
      })
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
    })
  },
})
