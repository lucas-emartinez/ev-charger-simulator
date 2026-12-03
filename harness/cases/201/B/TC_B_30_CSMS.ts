/**
 * TC_B_30_CSMS — Cold Boot Charging Station - Pending/Rejected - SecurityError
 * OCPP 2.0.1 Edition 4 Part 6, printed page 634. Use cases B02/B03. Requirements B02.FR.09, B03.FR.07.
 * Prerequisite: "The CSMS is configured to first respond to a BootNotificationRequest with status Pending or Rejected".
 * In the reference CSMS: registration status `rejected` (the owner disabled the station, PUT /api/v1/ocpp/{id}/registration).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_30_CSMS',
  title: 'Cold Boot Charging Station - Pending/Rejected - SecurityError',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    await t.csms.configureBootResponse('Rejected')
    const connected = await t.station.connect()
    t.assert(connected.ok, 'The CSMS must accept the connection of the registered station', {
      expected: 'HTTP 101',
      received: connected.httpStatus ? `HTTP ${connected.httpStatus}` : connected.error,
    })
    await t.step('1-2', 'BootNotificationRequest reason PowerUp; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.oneOf(response.status, ['Pending', 'Rejected'], 'BootNotificationResponse.status')
    })
    await t.step('3-4', 'StatusNotificationRequest Available; the CSMS responds with CALLERROR SecurityError', async () => {
      const error = await t.station.sendExpectingError('StatusNotification', {
        timestamp: t.station.now(),
        connectorStatus: 'Available',
        evseId: t.cfg.evseId,
        connectorId: t.cfg.connectorId,
      })
      t.equal(error.errorCode, 'SecurityError', 'CALLERROR errorCode (StatusNotificationRequest)')
      // The script lists the NotifyEventRequest (Delta, Connector.AvailabilityState = Available) together with the StatusNotificationRequest.
      const eventError = await t.station.sendExpectingError('NotifyEvent', {
        generatedAt: t.station.now(),
        seqNo: 0,
        tbc: false,
        eventData: [
          {
            eventId: 1,
            timestamp: t.station.now(),
            trigger: 'Delta',
            actualValue: 'Available',
            eventNotificationType: 'HardWiredNotification',
            component: { name: 'Connector', evse: { id: t.cfg.evseId, connectorId: t.cfg.connectorId } },
            variable: { name: 'AvailabilityState' },
          },
        ],
      })
      t.equal(eventError.errorCode, 'SecurityError', 'CALLERROR errorCode (NotifyEventRequest)')
    })
  },
})
