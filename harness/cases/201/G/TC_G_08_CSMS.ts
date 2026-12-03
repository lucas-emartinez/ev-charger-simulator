/**
 * TC_G_08_CSMS — Change Availability Connector - Inoperative to operative
 * OCPP 2.0.1 Edition 4 Part 6, printed page 732. Use case G03. Requirement(s): N/a.
 * Memory State: Unavailable for <Configured connectorId>; prepared through the connector based operator request.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_08_CSMS',
  title: 'Change Availability Connector - Inoperative to operative',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    // Preparation (Memory State: Unavailable for the configured connector).
    await t.csmsCall({
      step: 'prep',
      action: 'ChangeAvailability',
      trigger: () => t.csms.changeAvailability('Inoperative', t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Inoperative', 'ChangeAvailabilityRequest.operationalStatus (preparation)')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'ChangeAvailabilityRequest.evse.id (preparation)')
        t.equal(t.get(request, 'evse.connectorId'), t.cfg.connectorId, 'ChangeAvailabilityRequest.evse.connectorId (preparation)')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('prep', 'Test System reports Unavailable for the connector', () =>
      t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Unavailable'),
    )

    await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      trigger: () => t.csms.changeAvailability('Operative', t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Operative', 'ChangeAvailabilityRequest.operationalStatus')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'ChangeAvailabilityRequest.evse.id')
        t.equal(t.get(request, 'evse.connectorId'), t.cfg.connectorId, 'ChangeAvailabilityRequest.evse.connectorId')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'Test System notifies Available for the connector; CSMS responds accordingly', async () => {
      await t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Available')
    })
  },
})
