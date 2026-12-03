/**
 * TC_B_01_CSMS — Cold Boot Charging Station - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 629. Use case B01. Requirement B01.FR.02.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_01_CSMS',
  title: 'Cold Boot Charging Station - Accepted',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    // The tool validation of this case is the one inside the reusable state:
    // BootNotificationResponse.status must be Accepted.
    await t.step(1, 'Execute Reusable State Booted', () => t.state.booted())
  },
})
