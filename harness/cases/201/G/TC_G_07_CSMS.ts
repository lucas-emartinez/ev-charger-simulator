/**
 * TC_G_07_CSMS — Change Availability Connector - Operative to inoperative
 * OCPP 2.0.1 Edition 4 Part 6, printed page 731. Use case G03. Requirement(s): N/a.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_07_CSMS',
  title: 'Change Availability Connector - Operative to inoperative',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      trigger: () => t.csms.changeAvailability('Inoperative', t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Inoperative', 'ChangeAvailabilityRequest.operationalStatus')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'ChangeAvailabilityRequest.evse.id')
        t.equal(t.get(request, 'evse.connectorId'), t.cfg.connectorId, 'ChangeAvailabilityRequest.evse.connectorId')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'Test System notifies Unavailable for the connector; CSMS responds accordingly', async () => {
      await t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Unavailable')
    })
  },
})
