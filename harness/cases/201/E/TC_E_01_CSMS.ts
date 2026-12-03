/**
 * TC_E_01_CSMS — Start transaction options - PowerPathClosed
 * OCPP 2.0.1 Edition 4 Part 6, printed page 682. Use case E01(S5). Requirement E01.FR.05.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { connectorStatusAndEvent } from './helpers.ts'

export default defineCase({
  id: 'TC_E_01_CSMS',
  title: 'Start transaction options - PowerPathClosed',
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
    await t.step('5-6', 'TransactionEventRequest Started / ChargingStateChanged / SuspendedEVSE with idToken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'ChargingStateChanged',
        idToken: t.cfg.validIdToken,
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
        chargingState: 'SuspendedEVSE',
      })
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
    })
    await t.step('7-8', 'TransactionEventRequest Updated / ChargingStateChanged / Charging; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'Charging' })
    })
  },
})
