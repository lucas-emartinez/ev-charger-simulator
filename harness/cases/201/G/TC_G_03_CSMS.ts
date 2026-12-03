/**
 * TC_G_03_CSMS — Change Availability EVSE - Operative to inoperative
 * OCPP 2.0.1 Edition 4 Part 6, printed page 727. Use case G03. Requirement(s): N/a.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * Step 1 is the reusable state Unavailable for the configured evseId, whose validation requires
 * ChangeAvailabilityRequest.evse.id = evseId and connectorId omitted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_03_CSMS',
  title: 'Change Availability EVSE - Operative to inoperative',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step(1, 'Execute Reusable State Unavailable for <Configured evseId>', () => t.state.unavailable({ evseId: t.cfg.evseId }))
  },
})
