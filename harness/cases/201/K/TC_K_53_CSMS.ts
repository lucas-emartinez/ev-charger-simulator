/**
 * TC_K_53_CSMS — Charging with load leveling based on High Level Communication - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 794. Use case K15.
 * Requirements K15.FR.02, K15.FR.03, K15.FR.05, K15.FR.07, K15.FR.11.
 * Before: State is Authorized, State is EVConnectedPreSession.
 * The reusable state ISO15118SmartCharging is not implemented in the core (src/dsl/states.ts);
 * this case runs the same steps through ./_helpers.ts. The OCPP messages are plain JSON, no
 * ISO 15118 PKI is needed on the station side for them.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { authorizedAndConnected, iso15118SmartCharging } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_53_CSMS',
  title: 'Charging with load leveling based on High Level Communication - Success',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Authorized',
  async run(t) {
    await authorizedAndConnected(t)
    await t.step(1, 'Execute reusable state ISO15118SmartCharging', () => iso15118SmartCharging(t))
    await t.step(2, 'The CSMS does NOT send a SetChargingProfileRequest (no renegotiation without cause)', () =>
      t.station.expectNoCall('SetChargingProfile', 3000, 2),
    )
  },
})
