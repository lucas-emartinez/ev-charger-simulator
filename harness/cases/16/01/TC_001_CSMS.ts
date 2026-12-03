/**
 * TC_001_CSMS — Cold Boot Charge Point
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.1.1, Table 117, printed pages 106-107.
 * Feature profile: Core. Before: n/a (the scenario itself connects and boots the Charge Point).
 *
 * Step 5 "Every x seconds ... x equals interval from step 2" is a Charge Point (tool) behaviour:
 * the harness sends one Heartbeat.req after the boot instead of waiting the configured interval
 * (time-based values are shortened, see AUTHORING.md); the CSMS side of the step (6: respond
 * with a schema-valid Heartbeat.conf) is checked in full.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_001_CSMS',
  title: 'Cold Boot Charge Point',
  profile: 'Core',
  versions: ['1.6'],
  async run(t) {
    const connection = await t.station.connect()
    t.assert(connection.ok, 'The Central System must accept the WebSocket connection of a registered Charge Point with valid credentials', {
      expected: 'HTTP 101',
      received: connection.httpStatus ? `HTTP ${connection.httpStatus}` : connection.error,
    })
    const boot = await t.step('1-2', 'BootNotification.req; BootNotification.conf', async () => {
      const response = await t.station.boot()
      t.equal(response.status, 'Accepted', 'BootNotification.conf status')
      return response
    })
    await t.step('3-4', 'StatusNotification.req Available per connector and connectorId=0; StatusNotification.conf', async () => {
      for (const id of [0, ...t.station.model.connectors.map((connector) => connector.id)]) await t.station.statusNotification(id, 'Available')
    })
    await t.step('5-6', 'Heartbeat.req (every <interval of step 2> seconds); Heartbeat.conf', async () => {
      t.note(`Heartbeat sent once right after the boot; the interval of step 2 was ${String(boot.interval)} s (not waited out: time-based values are shortened).`)
      await t.station.heartbeat()
    })
  },
})
