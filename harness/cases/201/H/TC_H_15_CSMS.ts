/**
 * TC_H_15_CSMS — Reserve a connector with a specific type - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 745. Use cases H01(S3), H03.
 * Before: N/a (station Booted).
 * Manual action through the operator command reserve_now with connector_type and no connector
 * (connector 0 = no evseId); the CSMS builds the idToken from the stored card.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyStatus, validateReserveIdToken } from './_reservation.ts'

export default defineCase({
  id: 'TC_H_15_CSMS',
  title: 'Reserve a connector with a specific type - Success',
  profile: 'Reservation',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const connectorType = 'cType2' // <Configured connectorType>: the connector type of the station (default model)
    await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () =>
        t.csms.reserveNow(0, t.cfg.validIdToken.idToken, new Date(Date.now() + 3_600_000).toISOString(), undefined, connectorType),
      validate: (request) => {
        t.absent(request.evseId, 'ReserveNowRequest.evseId')
        t.equal(request.connectorType, connectorType, 'ReserveNowRequest.connectorType')
        validateReserveIdToken(t, request)
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'StatusNotification Reserved for the connector; CSMS responds accordingly', () => notifyStatus(t, 'Reserved'))
  },
})
