/**
 * TC_051_CSMS — Cancel Reservation
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.3, Table 168, printed page 144.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * ReserveNow.req and CancelReservation.req are asked for through the operator's reserve_now and
 * cancel_reservation commands; the cancellation names the reservationId the CSMS chose in step 1.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { laterExpiry } from './_reservation.ts'

export default defineCase16({
  id: 'TC_051_CSMS',
  title: 'Cancel Reservation',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const reserve = await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(t.cfg.connectorId, t.cfg.validIdTag, laterExpiry()),
      validate: (request) => t.assert(request.connectorId !== 0, 'ReserveNow.req connectorId does not equal 0', { expected: 'connectorId != 0', received: request.connectorId }),
      respond: { status: 'Accepted' },
    })
    const reservationId = reserve.payload.reservationId as number
    const connectorId = reserve.payload.connectorId as number
    await t.step('3-4', 'StatusNotification.req Reserved; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Reserved'))
    await t.csmsCall({
      step: '5-6',
      action: 'CancelReservation',
      trigger: () => t.csms.cancelReservation(reservationId),
      validate: (request) => t.equal(request.reservationId, reservationId, 'CancelReservation.req reservationId (the reservationId from step 1)'),
      respond: { status: 'Accepted' },
    })
    await t.step('7-8', 'StatusNotification.req Available; StatusNotification.conf', () => t.station.statusNotification(connectorId, 'Available'))
  },
})
