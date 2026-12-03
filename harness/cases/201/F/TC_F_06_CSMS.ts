/**
 * TC_F_06_CSMS — Remote unlock Connector - Without ongoing transaction - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 715. Use case F05. Requirement(s): n/a.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_06_CSMS',
  title: 'Remote unlock Connector - Without ongoing transaction - Accepted',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'UnlockConnector',
      // The script has no manual action line; the operator asks the CSMS to unlock the configured connector.
      trigger: () => t.csms.unlockConnector(t.cfg.connectorId),
      validate: (request) => {
        t.equal(request.evseId, t.cfg.evseId, 'UnlockConnectorRequest.evseId')
        t.equal(request.connectorId, t.cfg.connectorId, 'UnlockConnectorRequest.connectorId')
      },
      respond: { status: 'Unlocked' },
    })
  },
})
