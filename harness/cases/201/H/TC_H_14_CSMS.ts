/**
 * TC_H_14_CSMS — Reserve an unspecified EVSE - Amount of EVSEs available equals the amount of reservations
 * OCPP 2.0.1 Edition 4 Part 6, printed page 743. Use case H01(S1).
 * Before: N/a (station Booted). Step 1 runs once per configured EVSE: the station is
 * configured with two EVSEs so that the scenario has more than one reservation.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyStatus, validateReserveIdToken } from './_reservation.ts'

const EVSES = 2

export default defineCase({
  id: 'TC_H_14_CSMS',
  title: 'Reserve an unspecified EVSE - Amount of EVSEs available equals the amount of reservations',
  profile: 'Reservation',
  versions: ['2.0.1'],
  before: 'Booted',
  station: { evses: EVSES, connectorsPerEvse: 1 },
  async run(t) {
    for (let index = 1; index <= EVSES; index++) {
      await t.csmsCall({
        step: '1-2',
        action: 'ReserveNow',
        trigger: () => t.csms.reserveNow(0, t.cfg.validIdToken.idToken, new Date(Date.now() + 3_600_000).toISOString()),
        validate: (request) => {
          t.absent(request.evseId, 'ReserveNowRequest.evseId')
          t.absent(request.connectorType, 'ReserveNowRequest.connectorType')
          validateReserveIdToken(t, request)
        },
        respond: { status: 'Accepted' },
      })
    }
    await t.step('3-4', 'StatusNotification Reserved for all connectors; CSMS responds accordingly', async () => {
      for (const evse of t.station.model.evses) await notifyStatus(t, 'Reserved', evse.id)
    })
  },
})
