/**
 * TC_052_CSMS — Cancel Reservation - Rejected
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.3, Table 169, printed page 145.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * Manual actions: "Reserve a connector on the Charge Point" (operator reserve_now for
 * `<Configured ConnectorId>`) and "Cancel the reservation" (operator cancel_reservation with the
 * reservationId the CSMS chose). The script has no Central System validation; the expected result
 * ("processes the rejection") is checked on the CSMS's record of the CancelReservation command
 * (cases/16/_commandRecord.ts), which must hold the Rejected answer.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { expectProcessed } from '../_commandRecord.ts'
import { laterExpiry } from './_reservation.ts'

export default defineCase16({
  id: 'TC_052_CSMS',
  title: 'Cancel Reservation - Rejected',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const reserve = await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(t.cfg.connectorId, t.cfg.validIdTag, laterExpiry()),
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'StatusNotification.req Reserved; StatusNotification.conf', () => t.station.statusNotification(t.cfg.connectorId, 'Reserved'))
    const cancel = await t.csmsCall({
      step: '5-6',
      action: 'CancelReservation',
      trigger: () => t.csms.cancelReservation(reserve.payload.reservationId as number),
      respond: { status: 'Rejected' },
    })
    await expectProcessed(t, cancel, 'CancelReservation', 'Rejected', 'The Central System processes the rejection from the Charge Point to the cancel reservation message')
  },
})
