/**
 * TC_017_2_CSMS — Unlock connector - no charging session running (Fixed cable)
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.6.2, Table 131, printed page 119.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked to unlock `<Configured ConnectorId>` through its operator unlock command; the
 * Charge Point has a fixed cable and answers NotSupported. The script has no Central System
 * validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_017_2_CSMS',
  title: 'Unlock connector - no charging session running (Fixed cable)',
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
