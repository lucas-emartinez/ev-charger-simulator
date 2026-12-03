/**
 * TC_G_17_CSMS — Change Availability Connector - With ongoing transaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 735. Use case G03. Requirement(s): N/a.
 * Before: State is EnergyTransferStarted.
 * The "Wait for <Configured Transaction Duration>" between steps 2 and 3 is the wait the StopAuthorized state performs.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_17_CSMS',
  title: 'Change Availability Connector - With ongoing transaction',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeAvailability',
      // Note: "Request the CSMS to change the availability of one connector to inoperative".
      trigger: () => t.csms.changeAvailability('Inoperative', t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.operationalStatus, 'Inoperative', 'ChangeAvailabilityRequest.operationalStatus')
        t.equal(t.get(request, 'evse.id'), t.cfg.evseId, 'ChangeAvailabilityRequest.evse.id')
        t.equal(t.get(request, 'evse.connectorId'), t.cfg.connectorId, 'ChangeAvailabilityRequest.evse.connectorId')
      },
      respond: { status: 'Scheduled' },
    })
    await t.step(3, 'Execute Reusable State StopAuthorized', () => t.state.stopAuthorized())
    await t.step(4, 'Execute Reusable State EVConnectedPostSession', () => t.state.evConnectedPostSession())
    await t.step(5, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
    await t.step('6-7', 'Test System notifies Unavailable for the connector; CSMS responds accordingly', () =>
      t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, 'Unavailable'),
    )
  },
})
