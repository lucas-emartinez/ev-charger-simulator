/**
 * TC_H_20_CSMS — Charging Station cancels reservation when Faulted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 749. Use case H01.
 * Before: N/a (station Booted).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyStatus, validateReserveIdToken } from './_reservation.ts'

export default defineCase({
  id: 'TC_H_20_CSMS',
  title: 'Charging Station cancels reservation when Faulted',
  profile: 'Reservation',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const reserve = await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(t.cfg.evseId, t.cfg.validIdToken.idToken, new Date(Date.now() + 3_600_000).toISOString()),
      validate: (request) => {
        t.equal(request.evseId, t.cfg.evseId, 'ReserveNowRequest.evseId')
        t.absent(request.connectorType, 'ReserveNowRequest.connectorType')
        validateReserveIdToken(t, request)
      },
      respond: { status: 'Accepted' },
    })
    const reservationId = reserve.payload.id as number
    await t.step('3-4', 'StatusNotification Reserved; CSMS responds accordingly', () => notifyStatus(t, 'Reserved'))
    await t.step('5-6', 'StatusNotification Faulted; CSMS responds accordingly', () => notifyStatus(t, 'Faulted'))
    await t.step('7-8', 'ReservationStatusUpdateRequest Removed for the reservation of step 1; ReservationStatusUpdateResponse', async () => {
      await t.station.send('ReservationStatusUpdate', { reservationId, reservationUpdateStatus: 'Removed' })
    })
  },
})
