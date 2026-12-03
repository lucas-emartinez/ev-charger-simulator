/**
 * TC_048_3_CSMS — Reservation of a Connector - Unavailable
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.1, Table 165, printed page 142.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The ChangeAvailability.req is asked for through the operator's change_availability command for
 * `<Configured ConnectorId>`; the Charge Point answers as a conformant one (Accepted, the script
 * dictates no status) and reports the connector Unavailable. The ReserveNow.req for that connector
 * is answered Unavailable. The expected result has no tool validation; it is checked on the CSMS's record of the
 * ReserveNow command (cases/16/_commandRecord.ts), which must hold the Charge Point's answer.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { expectProcessed } from '../_commandRecord.ts'
import { reserveConnector } from './_reservation.ts'

export default defineCase16({
  id: 'TC_048_3_CSMS',
  title: 'Reservation of a Connector - Unavailable',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const availability = await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      trigger: () => t.csms.changeAvailability('Inoperative', t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.connectorId, t.cfg.connectorId, 'ChangeAvailability.req connectorId (<Configured ConnectorId>)')
        t.equal(request.type, 'Inoperative', 'ChangeAvailability.req type')
      },
    })
    const connectorId = availability.payload.connectorId as number
    // Step 3 validations (status Unavailable, connectorId from step 1) are the message the Test System sends.
    await t.step('3-4', 'StatusNotification.req Unavailable for the connectorId from step 1; StatusNotification.conf', () =>
      t.station.statusNotification(connectorId, 'Unavailable'),
    )
    const call = await reserveConnector(t, { step: '5-6', connectorId, status: 'Unavailable', connectorLabel: 'the connectorId from step 1' })
    await expectProcessed(t, call, 'ReserveNow', 'Unavailable', 'The Central System accepts the Reservation message with the not Accepted status')
  },
})
