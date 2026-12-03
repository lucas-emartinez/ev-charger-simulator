/**
 * TC_046_CSMS — Reservation of a Connector - Transaction
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.1, Table 161, printed page 140.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The ReserveNow.req is asked for through the operator's reserve_now command. Step 5 executes the
 * reusable state Charging; its Step 5 validation ("The reservationId is the reservationId from
 * step 1") is about the StartTransaction.req the Charge Point sends, which carries it.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { reserveConnector } from './_reservation.ts'

export default defineCase16({
  id: 'TC_046_CSMS',
  title: 'Reservation of a Connector - Transaction',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const { payload: request } = await reserveConnector(t, { status: 'Accepted' })
    await t.step('3-4', 'StatusNotification.req Reserved; StatusNotification.conf', () => t.station.statusNotification(t.cfg.connectorId, 'Reserved'))
    await t.step(5, 'Execute Reusable State Charging (StartTransaction.req with the reservationId from step 1)', () =>
      t.state.charging({ reservationId: request.reservationId as number }),
    )
  },
})
