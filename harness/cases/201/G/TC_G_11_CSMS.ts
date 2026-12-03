/**
 * TC_G_11_CSMS — Change Availability EVSE - With ongoing transaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 733. Use case G03. Requirement(s): N/a.
 * Before: State is EnergyTransferStarted.
 * The "Wait for <Configured Transaction Duration>" between steps 2 and 3 is the wait the StopAuthorized state performs.
 * The manual action addresses the EVSE: operator EVSE-level ChangeAvailability (evse_id).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_11_CSMS',
  title: 'Change Availability EVSE - With ongoing transaction',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      // Note: "Request the CSMS to change the availability to inoperative" (EVSE with the ongoing transaction).
      trigger: () => t.csms.changeAvailabilityEvse('Inoperative', t.cfg.evseId),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Inoperative', 'ChangeAvailabilityRequest.operationalStatus')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'ChangeAvailabilityRequest.evse.id')
        t.absent(t.get(request, 'evse.connectorId'), 'ChangeAvailabilityRequest.connectorId')
      },
      respond: { status: 'Scheduled' },
    })
    await t.step(3, 'Execute Reusable State StopAuthorized', () => t.state.stopAuthorized())
    await t.step(4, 'Execute Reusable State EVConnectedPostSession', () => t.state.evConnectedPostSession())
    await t.step(5, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
    await t.step('6-7', 'Test System notifies Unavailable for the connectors of the EVSE; CSMS responds accordingly', async () => {
      for (const evse of t.station.model.evses) {
        if (evse.id !== t.cfg.evseId) continue
        evse.operative = false
        for (const connector of evse.connectors) await t.station.notifyConnectorStatus(evse.id, connector.id, 'Unavailable')
      }
    })
  },
})
