/**
 * TC_C_08_CSMS — Authorization through authorization cache - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 658. Use case C12. Requirement C12_FR_03.
 * Before: State is EVConnectedPreSession. The idToken "configured in Authorization Cache" is the valid idToken.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_C_08_CSMS',
  title: 'Authorization through authorization cache - Accepted',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest Authorized / Updated with the cached valid idToken (no AuthorizeRequest); TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized', idToken: t.cfg.validIdToken })
      t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
    })
  },
})
