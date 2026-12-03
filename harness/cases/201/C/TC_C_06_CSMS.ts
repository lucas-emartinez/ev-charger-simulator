/**
 * TC_C_06_CSMS — Local start transaction - Authorization Blocked
 * OCPP 2.0.1 Edition 4 Part 6, printed page 656. Use case C01. Requirement C01.FR.07.
 * Configuration State: the idToken configured as Blocked at the Test System is set as Blocked at the CSMS.
 * The official "Reusable State(s)" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { newIdToken, registerToken, setTokenStatus } from './_support.ts'

export default defineCase({
  id: 'TC_C_06_CSMS',
  title: 'Local start transaction - Authorization Blocked',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const blocked = newIdToken('B')
    await registerToken(t, blocked, 'blocked_idtoken')
    await setTokenStatus(t, blocked, 'blocked')
    await t.step('1-2', 'AuthorizeRequest with the configured blocked idToken; AuthorizeResponse', async () => {
      const response = await t.station.authorize(blocked)
      t.oneOf(t.get(response, 'idTokenInfo.status'), ['Blocked', 'Invalid'], 'AuthorizeResponse.idTokenInfo.status')
    })
  },
})
