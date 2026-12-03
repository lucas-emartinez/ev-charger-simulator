/**
 * TC_E_11_CSMS — Start transaction options - DataSigned
 * OCPP 2.0.1 Edition 4 Part 6, printed page 695. Use case E01(S4). Requirement E01.FR.04.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 * `<Generated SignedMeterValueType>` is a real ECDSA P-256 signature (see helpers.ts).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { connectorStatusAndEvent, generatedSignedMeterValue } from './helpers.ts'

export default defineCase({
  id: 'TC_E_11_CSMS',
  title: 'Start transaction options - DataSigned',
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
    await t.step('5-6', 'TransactionEventRequest Started / SignedDataReceived with idToken and a signed Transaction.Begin meter value; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'SignedDataReceived',
        idToken: t.cfg.validIdToken,
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
        meterValue: [
          {
            timestamp: t.station.now(),
            sampledValue: [
              {
                value: 0.0,
                context: 'Transaction.Begin',
                signedMeterValue: generatedSignedMeterValue('0.0'),
              },
            ],
          },
        ],
      })
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
    })
    await t.step('7-8', 'TransactionEventRequest Updated / ChargingStateChanged / Charging; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingStateChanged', chargingState: 'Charging' })
    })
  },
})
