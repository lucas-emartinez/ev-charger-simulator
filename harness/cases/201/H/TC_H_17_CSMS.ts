/**
 * TC_H_17_CSMS — Cancel reservation of an EVSE - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 746. Use case H02.
 * Before: N/a (station Booted).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyStatus, validateReserveIdToken } from './_reservation.ts'

export default defineCase({
  id: 'TC_H_17_CSMS',
  title: 'Cancel reservation of an EVSE - Success',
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
    await t.csmsCall({
      step: '5-6',
      action: 'CancelReservation',
      trigger: () => t.csms.cancelReservation(reservationId),
      validate: (request) => {
        t.equal(request.reservationId, reservationId, 'CancelReservationRequest.reservationId (the id provided at step 1)')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('7-8', 'StatusNotification Available; CSMS responds accordingly', () => notifyStatus(t, 'Available'))
  },
})
