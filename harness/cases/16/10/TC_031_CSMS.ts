/**
 * TC_031_CSMS — Unlock Connector – Unknown Connector
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.10.2, Table 143, printed pages 126-127.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The connectorId is unknown to the Charge Point, not to the Central System: the CSMS can only be
 * asked to unlock a connector the station reported (its operator command answers 404 for any
 * other number), so it is asked to unlock `<Configured ConnectorId>` and the Test System answers
 * NotSupported, as the script dictates (OCPP 1.6 UnlockStatus NotSupported: "ConnectorId is
 * unknown"). The script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_031_CSMS',
  title: 'Unlock Connector – Unknown Connector',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'UnlockConnector',
      trigger: () => t.csms.unlockConnector(t.cfg.connectorId),
      validate: (request) => t.equal(request.connectorId, t.cfg.connectorId, 'UnlockConnector.req connectorId (<Configured ConnectorId>, as requested in the operator action)'),
      respond: { status: 'NotSupported' },
    })
  },
})
