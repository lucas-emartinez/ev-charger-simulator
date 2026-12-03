/**
 * TC_B_02_CSMS — Cold Boot Charging Station - Pending
 * OCPP 2.0.1 Edition 4 Part 6, printed page 632. Use case B02. Requirements B02.FR.01, B02.FR.06.
 * Prerequisite: "The CSMS is configured to first respond to a BootNotificationRequest with status Pending".
 * In the reference CSMS that is the station's registration status `pending` (owner setting
 * PUT /api/v1/ocpp/{id}/registration): the CSMS answers Pending, reads the device model during the
 * interval (GetBaseReport; the Test System answers it, B02.FR.01) and accepts the next boot. It may
 * also ask for that boot with TriggerMessage before the interval ends; the Test System answers such
 * unsolicited requests as a conformant station does.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_02_CSMS',
  title: 'Cold Boot Charging Station - Pending',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.csms.configureBootResponse('Pending')
    const connected = await t.station.connect()
    t.assert(connected.ok, 'The CSMS must accept the connection of the registered station', {
      expected: 'HTTP 101',
      received: connected.httpStatus ? `HTTP ${connected.httpStatus}` : connected.error,
    })
    let interval = 0
    await t.step('1-2', 'BootNotificationRequest reason PowerUp; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Pending', 'BootNotificationResponse.status')
      interval = typeof response.interval === 'number' ? response.interval : 0
    })
    // Notes of step 2: wait the interval (or <Configured heartbeatInterval> when it is 0).
    await t.sleep((interval > 0 ? interval : t.station.model.heartbeatIntervalS) * 1000)
    await t.step('3-4', 'BootNotificationRequest reason PowerUp; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('5-6', 'Current state of all connectors; the CSMS responds accordingly', () => t.station.notifyAllConnectors())
  },
})
