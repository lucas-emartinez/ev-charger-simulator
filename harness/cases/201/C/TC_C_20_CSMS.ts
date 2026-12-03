/**
 * TC_C_20_CSMS — Authorization through authorization cache - Invalid
 * OCPP 2.0.1 Edition 4 Part 6, printed page 659. Use case C12. Requirement C12_FR_03.
 * Before: State is EVConnectedPreSession. The configured invalid idToken is "Invalid in the cache but not in the CSMS":
 * in this harness it is simply an idToken the CSMS does not know.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_C_20_CSMS',
  title: 'Authorization through authorization cache - Invalid',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest Authorized / Updated with the configured invalid idToken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized', idToken: t.cfg.invalidIdToken })
      t.oneOf(t.get(response, 'idTokenInfo.status'), ['Invalid', 'Unknown'], 'TransactionEventResponse.idTokenInfo.status')
    })
  },
})
