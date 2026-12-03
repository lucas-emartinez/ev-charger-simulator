/**
 * TC_H_19_CSMS — Reserve a specific EVSE - Use a reserved EVSE with GroupId
 * OCPP 2.0.1 Edition 4 Part 6, printed page 748. Use cases H01, H03.
 * Before: N/a (station Booted). The groupIdToken is requested through the operator's
 * parent tag field.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyStatus, validateReserveIdToken } from './_reservation.ts'

export default defineCase({
  id: 'TC_H_19_CSMS',
  title: 'Reserve a specific EVSE - Use a reserved EVSE with GroupId',
  profile: 'Reservation',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(t.cfg.evseId, t.cfg.validIdToken.idToken, new Date(Date.now() + 3_600_000).toISOString(), 'HARNESS-GROUP-01'),
      validate: (request) => {
        t.equal(request.evseId, t.cfg.evseId, 'ReserveNowRequest.evseId')
        t.absent(request.connectorType, 'ReserveNowRequest.connectorType')
        t.present(request.groupIdToken, 'ReserveNowRequest.groupIdToken')
        validateReserveIdToken(t, request)
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'StatusNotification Reserved; CSMS responds accordingly', () => notifyStatus(t, 'Reserved'))
  },
})
