/**
 * TC_H_01_CSMS — Reserve a specific EVSE - Accepted - Valid idToken
 * OCPP 2.0.1 Edition 4 Part 6, printed page 739. Use cases H01(S2), H03.
 * Before: N/a (the CSMS can only address a connected station, so the station is Booted).
 * Step 1 is "Execute Reusable State Reserved for <Configured evseId>"; the state's own tool
 * validations (evseId, connectorType omitted, idToken.idToken, idToken.type) apply.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_H_01_CSMS',
  title: 'Reserve a specific EVSE - Accepted - Valid idToken',
  profile: 'Reservation',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step(1, 'Execute Reusable State Reserved for <Configured evseId>', () => t.state.reserved(t.cfg.evseId))
  },
})
