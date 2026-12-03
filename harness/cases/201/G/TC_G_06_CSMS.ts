/**
 * TC_G_06_CSMS — Change Availability Charging Station - Inoperative to operative
 * OCPP 2.0.1 Edition 4 Part 6, printed page 730. Use case G04. Requirement(s): N/a.
 * Before: Charging Station set to Unavailable (original status Available). The script's Manual Action
 * line says "to Inoperative" but the title, the description and the tool validations (operationalStatus
 * Operative) describe the change to Operative; Operative is what is requested and asserted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_06_CSMS',
  title: 'Change Availability Charging Station - Inoperative to operative',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Unavailable',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    t.station.model.operative = false
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      trigger: () => t.csms.changeAvailability('Operative', 0),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Operative', 'ChangeAvailabilityRequest.operationalStatus')
        t.absent(request.evse, 'ChangeAvailabilityRequest.evseId / connectorId')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'Test System notifies Available for all connectors; CSMS responds accordingly', async () => {
      t.station.model.operative = true
      await t.station.notifyAllConnectors()
    })
  },
})
