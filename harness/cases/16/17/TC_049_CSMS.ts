/**
 * TC_049_CSMS — Reservation of a Charge Point - Transaction
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.2, Table 167, printed page 143.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The operator reserves the Charge Point (connector 0, an unspecified connector) through the
 * reserve_now command. The script dictates no ReserveNow.conf status, but its step 3 (status
 * Reserved) is what a Charge Point that accepted the reservation sends, so the Test System answers
 * Accepted. With one connector, that connector is the one that becomes Reserved
 * (ChargePointStatus of connectorId 0 can only be Available, Unavailable or Faulted).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { laterExpiry } from './_reservation.ts'

export default defineCase16({
  id: 'TC_049_CSMS',
  title: 'Reservation of a Charge Point - Transaction',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(0, t.cfg.validIdTag, laterExpiry()),
      validate: (request) => {
        t.equal(request.connectorId, 0, 'ReserveNow.req connectorId')
        t.equal(request.idTag, t.cfg.validIdTag, 'ReserveNow.req idTag (<Configured Valid IdTag>, as requested in the operator action)')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'StatusNotification.req Reserved; StatusNotification.conf', () => t.station.statusNotification(t.cfg.connectorId, 'Reserved'))
  },
})
