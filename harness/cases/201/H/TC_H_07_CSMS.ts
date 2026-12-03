/**
 * TC_H_07_CSMS — Reserve a specific EVSE - Reservation Ended / not used
 * OCPP 2.0.1 Edition 4 Part 6, printed page 740. Use cases H01(S2), H04.
 * Before: N/a (station Booted so the CSMS can address it).
 * The reservation expires after the (shortened) configured transaction duration.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyStatus, validateReserveIdToken } from './_reservation.ts'

export default defineCase({
  id: 'TC_H_07_CSMS',
  title: 'Reserve a specific EVSE - Reservation Ended / not used',
  profile: 'Reservation',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const expiry = new Date(Date.now() + t.cfg.transactionDurationMs)
    // Manual Action + steps 1-2: ReserveNowRequest (expiryDateTime = now + transaction duration), status Accepted.
    const reserve = await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(t.cfg.evseId, t.cfg.validIdToken.idToken, expiry.toISOString()),
      validate: (request) => {
        t.equal(request.evseId, t.cfg.evseId, 'ReserveNowRequest.evseId')
        t.absent(request.connectorType, 'ReserveNowRequest.connectorType')
        validateReserveIdToken(t, request)
      },
      respond: { status: 'Accepted' },
    })
    const reservationId = reserve.payload.id as number
    await t.step('3-4', 'StatusNotification Reserved; CSMS responds accordingly', () => notifyStatus(t, 'Reserved'))
    // Note of step 5: the Test System waits until the expiryDateTime of step 1 has passed.
    const remaining = new Date(reserve.payload.expiryDateTime as string).getTime() - Date.now()
    if (remaining > 0) await t.sleep(remaining + 50)
    await t.step('5-6', 'StatusNotification Available after expiry; CSMS responds accordingly', () => notifyStatus(t, 'Available'))
    await t.step('7-8', 'ReservationStatusUpdateRequest Expired for the reservation of step 1; ReservationStatusUpdateResponse', async () => {
      await t.station.send('ReservationStatusUpdate', { reservationId, reservationUpdateStatus: 'Expired' })
    })
  },
})
