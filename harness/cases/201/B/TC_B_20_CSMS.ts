/**
 * TC_B_20_CSMS — Reset Charging Station - Without ongoing transaction - OnIdle
 * OCPP 2.0.1 Edition 4 Part 6, printed page 647. Use case B11. Requirement B11.FR.04.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_20_CSMS',
  title: 'Reset Charging Station - Without ongoing transaction - OnIdle',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.csmsCall({
      step: '1-2',
      action: 'Reset',
      // Manual action: "Request the CSMS to reboot the Charging Station with type OnIdle".
      trigger: () => t.csms.reset('OnIdle'),
      validate: (request) => {
        t.absent(request.evseId, 'ResetRequest.evseId')
        t.equal(request.type, 'OnIdle', 'ResetRequest.type (as requested in the manual action)')
      },
      respond: { status: 'Accepted' },
    })
    // A station that accepted a reset reboots: the WebSocket is closed and opened again.
    await t.step('3-4', 'BootNotificationRequest after the reboot; BootNotificationResponse', async () => {
      await t.station.disconnect()
      const reconnect = await t.station.connect()
      t.assert(reconnect.ok, 'The CSMS must accept the reconnection of the station after the reset', {
        expected: 'HTTP 101',
        received: reconnect.httpStatus ? `HTTP ${reconnect.httpStatus}` : reconnect.error,
      })
      const response = await t.station.boot('RemoteReset')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('5-6', 'Test System notifies connectorStatus Available for all connectors; CSMS responds accordingly', async () => {
      await t.station.notifyAllConnectors()
    })
  },
})
