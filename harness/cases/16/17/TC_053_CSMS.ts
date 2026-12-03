/**
 * TC_053_CSMS — Use a reserved Connector with parentIdTag
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.4, Table 170, printed pages 146-147.
 * Feature profile: Reservation. Prerequisite: the Central System supports the Reservation feature
 * profile. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * Manual action "Reserve a connector": the operator's reserve_now command with
 * `<Configured Valid IdTag>` and `<Configured ParentIdTag>`, so step 1 carries "a reservationId, an
 * idTag and a parentIdTag" (the parentIdTag is checked as the value the manual action asked for).
 * Step 5 is the reusable state Charging presented by a different idTag (`validIdTag2`) that has
 * the same parentIdTag, with the reservationId of step 1 in StartTransaction.req. The expected
 * result ("the parentIdTag from the reservation can charge on the reserved Connector") is checked
 * the way a Charge Point decides it: Authorize.conf for the different idTag must carry the
 * reservation's parentIdTag, else the Charge Point would not start on the reserved connector.
 *
 * Product configuration the script does not have, reported as an EXTRA MANUAL ACTION: the
 * Central System only knows that two cards share a parentIdTag when the operator registers both
 * cards with that group (POST /api/v1/rfid with group_id).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { laterExpiry } from './_reservation.ts'

export default defineCase16({
  id: 'TC_053_CSMS',
  title: 'Use a reserved Connector with parentIdTag',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const { validIdTag, validIdTag2, parentIdTag, connectorId } = t.cfg
    await t.extraManualAction('Before', `Operator registers ${validIdTag} and ${validIdTag2} as cards of the group (parentIdTag) ${parentIdTag}`, 'POST /api/v1/rfid with group_id', async () => {
      for (const idTag of [validIdTag, validIdTag2]) {
        const response = await t.csms.rest('POST', '/api/v1/rfid', { id_token: idTag, label: 'harness TC_053_CSMS', group_id: parentIdTag })
        if (!response.ok) t.blocked('configure a parentIdTag (group) for an idTag', `POST /api/v1/rfid answered HTTP ${response.status} ${JSON.stringify(response.body)}`)
      }
    })

    const reserve = await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(connectorId, validIdTag, laterExpiry(), parentIdTag),
      validate: (request) => {
        t.assert(request.connectorId !== 0, 'ReserveNow.req connectorId does not equal 0', { expected: 'connectorId != 0', received: request.connectorId })
        t.equal(request.parentIdTag, parentIdTag, 'ReserveNow.req parentIdTag (as requested in the manual action)')
      },
      respond: { status: 'Accepted' },
    })
    const reservedConnector = reserve.payload.connectorId as number
    const reservationId = reserve.payload.reservationId as number
    await t.step('3-4', 'StatusNotification.req Reserved; StatusNotification.conf', () => t.station.statusNotification(reservedConnector, 'Reserved'))
    await t.step(5, `[EV driver presents ${validIdTag2}, a different idTag with the parentIdTag from step 1] Execute Reusable State Charging`, async () => {
      const authorize = await t.state.authorized(validIdTag2)
      // A Charge Point lets a different idTag use the reservation only when the Central System
      // returns the reservation's parentIdTag for it (OCPP 1.6 section 5.13); otherwise it does not start.
      t.equal(t.get(authorize, 'idTagInfo.parentIdTag'), parentIdTag, 'Authorize.conf idTagInfo.parentIdTag (parentIdTag of the reservation; the Charge Point starts on the reserved connector only when it matches)')
      await t.state.charging({ connectorId: reservedConnector, idTag: validIdTag2, reservationId })
    })
  },
})
