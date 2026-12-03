/**
 * TC_F_24_CSMS — Trigger message - StatusNotification - Specific EVSE - Occupied
 * OCPP 2.0.1 Edition 4 Part 6, printed page 724, 725. Use case F06. Requirement(s): F06.FR.01,F06.FR.02,F06.FR.13.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * Steps 1 and 5 allow StatusNotificationRequest or NotifyEventRequest (AvailabilityState); the StatusNotification form is sent.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_24_CSMS',
  title: 'Trigger message - StatusNotification - Specific EVSE - Occupied',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.step('1-2', 'Test System notifies the current state of the connector (Occupied); CSMS responds accordingly', async () => {
      await t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Occupied')
    })
    await t.csmsCall({
      step: '3-4',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('StatusNotification', t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.requestedMessage, 'StatusNotification', 'TriggerMessageRequest.requestedMessage')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'TriggerMessageRequest.evse.id')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('5-6', 'Test System notifies the current state of the connector (Occupied); CSMS responds accordingly', async () => {
      await t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Occupied')
    })
  },
})
