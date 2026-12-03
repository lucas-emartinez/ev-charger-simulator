/**
 * TC_078_CSMS — Invalid CentralSystemCertificate Security Event
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.2, Table 185, printed page 161.
 * Feature profile: Security. Prerequisite: the Central System supports security profile 2 and/or 3
 * (this run: profile 2). Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * "<Configured certificate>" is a self-signed root CA generated for the case; the InstallCertificate.req
 * is asked for through the operator's certificate operations, after the trust-anchor enrollment the
 * product requires (EXTRA MANUAL ACTION, see _security.ts installRoot). The Charge
 * Point rejects it ("the OCTT will reject any certificate") and reports the security event.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { configuredRoot, installRoot } from './_security.ts'

const KIND = 'CentralSystemRootCertificate'

export default defineCase16({
  id: 'TC_078_CSMS',
  title: 'Invalid CentralSystemCertificate Security Event',
  profile: 'Security',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const certificate = configuredRoot(KIND)
    await installRoot(t, { step: '1-2', kind: KIND, pem: certificate, status: 'Rejected', certificateLabel: '<Configured certificate>' })
    await t.step('3-4', 'SecurityEventNotification.req type InvalidCentralSystemCertificate; SecurityEventNotification.conf', () =>
      t.station.send('SecurityEventNotification', { type: 'InvalidCentralSystemCertificate', timestamp: t.station.now(), techInfo: 'InstallCertificate rejected' }),
    )
  },
})
