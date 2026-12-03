/**
 * TC_G_04_CSMS — Change Availability EVSE - Inoperative to operative
 * OCPP 2.0.1 Edition 4 Part 6, printed page 728. Use case G03. Requirement(s): N/a.
 * Memory State: Unavailable for <Configured evseId>. The preparation makes that EVSE Inoperative through
 * the operator's EVSE-level ChangeAvailability, so that this case is judged on its own step 1.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_04_CSMS',
  title: 'Change Availability EVSE - Inoperative to operative',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    // Preparation (Memory State: Unavailable for the configured evseId).
    await t.csmsCall({
      step: 'prep',
      action: 'ChangeAvailability',
      trigger: () => t.csms.changeAvailabilityEvse('Inoperative', t.cfg.evseId),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Inoperative', 'ChangeAvailabilityRequest.operationalStatus (preparation)')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'ChangeAvailabilityRequest.evse.id (preparation)')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('prep', 'Test System reports Unavailable for the connectors of the EVSE', async () => {
      for (const evse of t.station.model.evses) {
        if (evse.id !== t.cfg.evseId) continue
        evse.operative = false
        for (const connector of evse.connectors) await t.station.notifyConnectorStatus(evse.id, connector.id, 'Unavailable')
      }
    })

    await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      // Manual action: "Request the CSMS to change the availability of an EVSE to Operative".
      trigger: () => t.csms.changeAvailabilityEvse('Operative', t.cfg.evseId),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Operative', 'ChangeAvailabilityRequest.operationalStatus')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'ChangeAvailabilityRequest.evse.id')
        t.absent(t.get(request, 'evse.connectorId'), 'ChangeAvailabilityRequest.connectorId')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'Test System notifies Available for all connectors of the EVSE; CSMS responds accordingly', async () => {
      for (const evse of t.station.model.evses) {
        if (evse.id !== t.cfg.evseId) continue
        evse.operative = true
        for (const connector of evse.connectors) await t.station.notifyConnectorStatus(evse.id, connector.id, 'Available')
      }
    })
  },
})
