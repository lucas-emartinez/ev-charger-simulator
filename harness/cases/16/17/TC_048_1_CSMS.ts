/**
 * TC_048_1_CSMS — Reservation of a Connector - Faulted
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.1, Table 163, printed page 141.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The Central System attempts to reserve a Connector; the Charge Point answers Faulted. The expected result ("The Central System accepts
 * the Reservation message with the not Accepted status") has no tool validation; it is checked on the CSMS's record of the
 * command (cases/16/_commandRecord.ts), which must hold the Charge Point's answer.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { expectProcessed } from '../_commandRecord.ts'
import { reserveConnector } from './_reservation.ts'

export default defineCase16({
  id: 'TC_048_1_CSMS',
  title: 'Reservation of a Connector - Faulted',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const call = await reserveConnector(t, { status: 'Faulted' })
    await expectProcessed(t, call, 'ReserveNow', 'Faulted', 'The Central System accepts the Reservation message with the not Accepted status')
  },
})
