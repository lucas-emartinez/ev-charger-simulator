/**
 * TC_G_14_CSMS — Change Availability Charging Station - With ongoing transaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 734. Use case G04. Requirement(s): N/a.
 * Before: State is EnergyTransferStarted.
 * The "Wait for <Configured Transaction Duration>" before step 5 is the wait the StopAuthorized state performs.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_14_CSMS',
  title: 'Change Availability Charging Station - With ongoing transaction',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      // Note: "Request the CSMS to change the availability of the station to inoperative".
      trigger: () => t.csms.changeAvailability('Inoperative', 0),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Inoperative', 'ChangeAvailabilityRequest.operationalStatus')
        t.absent(request.evse, 'ChangeAvailabilityRequest.evseId / connectorId')
      },
      respond: { status: 'Scheduled' },
    })
    await t.step('3-4', 'Test System notifies Unavailable for all unoccupied connectors; CSMS responds accordingly', async () => {
      t.station.model.operative = false
      for (const evse of t.station.model.evses) {
        for (const connector of evse.connectors) {
          if (connector.status === 'Occupied') continue
          await t.station.notifyConnectorStatus(evse.id, connector.id, 'Unavailable')
        }
      }
    })
    await t.step(5, 'Execute Reusable State StopAuthorized', () => t.state.stopAuthorized())
    await t.step(6, 'Execute Reusable State EVConnectedPostSession', () => t.state.evConnectedPostSession())
    await t.step(7, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
    await t.step('8-9', 'Test System notifies Unavailable for the configured connector; CSMS responds accordingly', () =>
      t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Unavailable'),
    )
  },
})
