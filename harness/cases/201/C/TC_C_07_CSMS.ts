/**
 * TC_C_07_CSMS — Local start transaction - Authorization Expired
 * OCPP 2.0.1 Edition 4 Part 6, printed page 657. Use case C01. Requirement C01.FR.07.
 * Configuration State: the idToken configured as Expired at the Test System is set as Expired at the CSMS.
 * The official "Reusable State(s)" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configureTokenAttribute, newIdToken } from './_support.ts'

export default defineCase({
  id: 'TC_C_07_CSMS',
  title: 'Local start transaction - Authorization Expired',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const expired = newIdToken('E')
    // Configuration State: the product API has no field for a token expiry date (the RFID status
    // is active | suspended | blocked | lost). Try the only plausible field; if the CSMS refuses, BLOCKED.
    await configureTokenAttribute(t, expired, { valid_until: new Date(Date.now() - 86_400_000).toISOString() }, 'configure an expired idToken (expiry date) at the CSMS')
    await t.step('1-2', 'AuthorizeRequest with the configured expired idToken; AuthorizeResponse', async () => {
      const response = await t.station.authorize(expired)
      t.oneOf(t.get(response, 'idTokenInfo.status'), ['Expired', 'Invalid'], 'AuthorizeResponse.idTokenInfo.status')
    })
  },
})
