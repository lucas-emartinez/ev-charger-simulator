/**
 * TC_E_10_CSMS — Start transaction options - Authorized - Local
 * OCPP 2.0.1 Edition 4 Part 6, printed page 694. Use case E01(S3). Requirement E01.FR.03.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_10_CSMS',
  title: 'Start transaction options - Authorized - Local',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'AuthorizeRequest with the configured valid idToken; AuthorizeResponse', async () => {
      const response = await t.station.authorize(t.cfg.validIdToken)
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'AuthorizeResponse.idTokenInfo.status')
    })
    await t.step('3-4', 'TransactionEventRequest Started / Authorized with idToken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'Authorized',
        idToken: t.cfg.validIdToken,
      })
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
    })
  },
})
