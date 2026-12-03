/**
 * TC_B_31_CSMS — Cold Boot Charging Station - Pending/Rejected - TriggerMessage
 * OCPP 2.0.1 Edition 4 Part 6, printed page 635. Use cases B02, F06. Requirements N/a.
 * Prerequisite: "The CSMS is configured to first respond to a BootNotificationRequest with status Pending or Rejected".
 * In the reference CSMS: registration status `pending` (PUT /api/v1/ocpp/{id}/registration). After reading the
 * device model (GetBaseReport, answered by the Test System as a conformant station) the CSMS accepts
 * the station and sends TriggerMessage(BootNotification) without waiting for the interval.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_31_CSMS',
  title: 'Cold Boot Charging Station - Pending/Rejected - TriggerMessage',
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
    // Registered before the boot: the TriggerMessage may follow the BootNotificationResponse at once.
    const trigger = t.station.expectCall('TriggerMessage', {
      step: '3-4',
      match: (request) => request.requestedMessage === 'BootNotification',
      validate: (request) => t.equal(request.requestedMessage, 'BootNotification', 'TriggerMessageRequest.requestedMessage'),
      respond: { status: 'Accepted' },
    })
    let interval = 0
    await t.step('1-2', 'BootNotificationRequest reason PowerUp; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.oneOf(response.status, ['Pending', 'Rejected'], 'BootNotificationResponse.status')
      interval = typeof response.interval === 'number' ? response.interval : 0
    })
    await t.step('3-4', 'The CSMS sends TriggerMessageRequest (before the interval expires); TriggerMessageResponse Accepted', async () => {
      const started = Date.now()
      await trigger
      // Purpose of the script (not a tool validation): the request comes before the interval expired.
      t.note(`TriggerMessage(BootNotification) received ${((Date.now() - started) / 1000).toFixed(1)} s into step 3-4; BootNotificationResponse.interval = ${interval} s`)
    })
    await t.step('5-6', 'BootNotificationRequest reason Triggered; BootNotificationResponse', async () => {
      const response = await t.station.boot('Triggered')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('7-8', 'Current state of all connectors; the CSMS responds accordingly', () => t.station.notifyAllConnectors())
  },
})
