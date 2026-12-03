/**
 * TC_H_22_CSMS — Reserve a specific EVSE - Configured to Reject
 * OCPP 2.0.1 Edition 4 Part 6, printed page 751. Use case H01.
 * Before: N/a (station Booted). The printed script lists no manual action, but the CSMS only
 * sends ReserveNow when an operator asks for it, so the reservation is requested for the
 * configured EVSE. There are no tool validations.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_H_22_CSMS',
  title: 'Reserve a specific EVSE - Configured to Reject',
  profile: 'Reservation',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(t.cfg.evseId, t.cfg.validIdToken.idToken, new Date(Date.now() + 3_600_000).toISOString()),
      respond: { status: 'Rejected' },
    })
  },
})
