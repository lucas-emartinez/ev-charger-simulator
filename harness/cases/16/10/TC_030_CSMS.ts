/**
 * TC_030_CSMS — Unlock Connector – Unlock Failure
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.10.1, Table 142, printed page 126.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked to unlock `<Configured ConnectorId>` through its operator unlock command; the
 * Charge Point fails to unlock and answers UnlockFailed. The script has no Central System
 * validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_030_CSMS',
  title: 'Unlock Connector – Unlock Failure',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'UnlockConnector',
      trigger: () => t.csms.unlockConnector(t.cfg.connectorId),
      validate: (request) => t.equal(request.connectorId, t.cfg.connectorId, 'UnlockConnector.req connectorId (<Configured ConnectorId>, as requested in the operator action)'),
      respond: { status: 'UnlockFailed' },
    })
  },
})
