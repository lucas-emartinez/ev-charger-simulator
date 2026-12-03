/**
 * TC_H_08_CSMS — Reserve an unspecified EVSE - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 742. Use cases H01(S1), H03.
 * Before: N/a (station Booted). The station has one EVSE, so the optional step 3 runs.
 * "Unspecified EVSE" = operator connector number 0 (the request must carry no evseId).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyStatus, validateReserveIdToken } from './_reservation.ts'

export default defineCase({
  id: 'TC_H_08_CSMS',
  title: 'Reserve an unspecified EVSE - Accepted',
  profile: 'Reservation',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(0, t.cfg.validIdToken.idToken, new Date(Date.now() + 3_600_000).toISOString()),
      validate: (request) => {
        t.absent(request.evseId, 'ReserveNowRequest.evseId')
        t.absent(request.connectorType, 'ReserveNowRequest.connectorType')
        validateReserveIdToken(t, request)
      },
      respond: { status: 'Accepted' },
    })
    // Executed because the Test System is configured with only one EVSE.
    await t.step('3-4', 'StatusNotification Reserved for the configured EVSE; CSMS responds accordingly', () => notifyStatus(t, 'Reserved'))
  },
})
