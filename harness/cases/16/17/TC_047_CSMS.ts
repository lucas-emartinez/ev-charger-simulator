/**
 * TC_047_CSMS — Reservation of a Connector - Expire
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.17.1, Table 162, printed page 140.
 * Feature profile: Reservation. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * `<Configured Expiry Date Offset>` is EXPIRY_OFFSET_MS; the operator asks the CSMS for a
 * reservation that expires at "now + offset" and the Step 1 validation checks the expiryDate the
 * CSMS sent against that instant (to the second: the dateTime may be sent without fractions).
 * The Charge Point then waits for the expiry before step 5.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

const EXPIRY_OFFSET_MS = 5_000

export default defineCase16({
  id: 'TC_047_CSMS',
  title: 'Reservation of a Connector - Expire',
  profile: 'Reservation',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const expiry = new Date(Date.now() + EXPIRY_OFFSET_MS)
    const call = await t.csmsCall({
      step: '1-2',
      action: 'ReserveNow',
      trigger: () => t.csms.reserveNow(t.cfg.connectorId, t.cfg.validIdTag, expiry.toISOString()),
      validate: (request) => {
        t.equal(request.connectorId, t.cfg.connectorId, 'ReserveNow.req connectorId (<Configured ConnectorId>)')
        t.equal(request.idTag, t.cfg.validIdTag, 'ReserveNow.req idTag (<Configured Valid IdTag>)')
        const sent = Date.parse(String(request.expiryDate))
        t.assert(Number.isFinite(sent) && Math.abs(sent - expiry.getTime()) < 1000, 'ReserveNow.req expiryDate must be the current time plus <Configured Expiry Date Offset>', {
          expected: expiry.toISOString(),
          received: request.expiryDate,
        })
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'StatusNotification.req Reserved; StatusNotification.conf', () => t.station.statusNotification(t.cfg.connectorId, 'Reserved'))
    await t.step('5-6', 'EV driver does not arrive before the expiry date: StatusNotification.req Available; StatusNotification.conf', async () => {
      const wait = Date.parse(String(call.payload.expiryDate)) - Date.now()
      if (wait > 0) await t.sleep(wait + 100)
      await t.station.statusNotification(t.cfg.connectorId, 'Available')
    })
  },
})
