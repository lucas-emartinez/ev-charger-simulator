/**
 * TC_G_05_CSMS — Change Availability Charging Station - Operative to inoperative
 * OCPP 2.0.1 Edition 4 Part 6, printed page 729. Use case G04.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_05_CSMS',
  title: 'Change Availability Charging Station - Operative to inoperative',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      // Manual action: "Request the CSMS to change the availability of the Charging Station to Inoperative".
      trigger: () => t.csms.changeAvailability('Inoperative', 0),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Inoperative', 'ChangeAvailabilityRequest.operationalStatus')
        // "evseId omit, connectorId omit": the request addresses the whole station.
        t.absent(request.evse, 'ChangeAvailabilityRequest.evse')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'Test System notifies connectorStatus Unavailable for all connectors; CSMS responds accordingly', async () => {
      t.station.model.operative = false
      await t.station.notifyAllConnectors()
    })
  },
})
