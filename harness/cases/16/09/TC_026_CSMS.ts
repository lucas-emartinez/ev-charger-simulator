/**
 * TC_026_CSMS — Remote Start Charging Session – Rejected
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.9.1, Table 140, printed page 125.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * "The CPO remotely requests a start transaction": the operator remote start with
 * `<Configured Valid IdTag>` (one of the operator's own cards) on `<Configured ConnectorId>`. The
 * Charge Point rejects it. The script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_026_CSMS',
  title: 'Remote Start Charging Session – Rejected',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'RemoteStartTransaction',
      trigger: () => t.csms.remoteStartTransaction({ idTag: t.cfg.validIdTag, connectorId: t.cfg.connectorId }),
      validate: (request) => {
        t.equal(request.idTag, t.cfg.validIdTag, 'RemoteStartTransaction.req idTag (<Configured Valid IdTag>, as requested in the operator action)')
        t.equal(request.connectorId, t.cfg.connectorId, 'RemoteStartTransaction.req connectorId (<Configured ConnectorId>, as requested in the operator action)')
      },
      respond: { status: 'Rejected' },
    })
  },
})
