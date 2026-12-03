/**
 * TC_048_4_CSMS — Reservation of a Connector - Rejected
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.1, Table 166, printed page 143.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The Central System attempts to reserve a Connector; the Charge Point answers Rejected. The expected result ("The Central System accepts
 * the Reservation message with the not Accepted status") has no tool validation; it is checked on the CSMS's record of the
 * command (cases/16/_commandRecord.ts), which must hold the Charge Point's answer.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { expectProcessed } from '../_commandRecord.ts'
import { reserveConnector } from './_reservation.ts'

export default defineCase16({
  id: 'TC_048_4_CSMS',
  title: 'Reservation of a Connector - Rejected',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const call = await reserveConnector(t, { status: 'Rejected' })
    await expectProcessed(t, call, 'ReserveNow', 'Rejected', 'The Central System accepts the Reservation message with the not Accepted status')
  },
})
