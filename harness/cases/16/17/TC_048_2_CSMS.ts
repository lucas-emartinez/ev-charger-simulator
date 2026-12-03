/**
 * TC_048_2_CSMS — Reservation of a Connector - Occupied
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.1, Table 164, printed page 141.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The EV driver plugs in (Preparing), then the Central System sends a ReserveNow.req for that
 * connector, which the Charge Point answers Occupied. The expected result ("The Central System
 * accepts the Reservation message with the not Accepted status") has no tool validation; it is checked on the CSMS's record of the
 * command (cases/16/_commandRecord.ts), which must hold the Charge Point's answer.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { expectProcessed } from '../_commandRecord.ts'
import { reserveConnector } from './_reservation.ts'

export default defineCase16({
  id: 'TC_048_2_CSMS',
  title: 'Reservation of a Connector - Occupied',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    // Step 1 validations (status Preparing, connectorId <Configured ConnectorId>) are the message the Test System sends.
    await t.step('1-2', 'EV driver plugs in cable: StatusNotification.req Preparing on <Configured ConnectorId>; StatusNotification.conf', () =>
      t.station.statusNotification(t.cfg.connectorId, 'Preparing'),
    )
    const call = await reserveConnector(t, { step: '3-4', connectorId: t.cfg.connectorId, status: 'Occupied', connectorLabel: 'the connectorId from step 1' })
    await expectProcessed(t, call, 'ReserveNow', 'Occupied', 'The Central System accepts the Reservation message with the not Accepted status')
  },
})
