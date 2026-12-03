/**
 * TC_077_CSMS — Invalid ChargePointCertificate Security Event
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.2, Table 184, printed pages 160-161.
 * Feature profile: Security. Prerequisite: the Central System supports security profile 3.
 * Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * Same set-up as TC_074 (sp3, pkiIssuer, ExtendedTriggerMessage through the operator's certificate
 * operation). Step 5 validation "The certificate is <Signed ChargePointCertificate>": the chain is
 * signed by the Certificate Authority and its leaf carries the CSR key. The Charge Point rejects it
 * and reports InvalidChargePointCertificate.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { checkIssuedChain, signChargePointCertificate } from './_security.ts'

export default defineCase16({
  id: 'TC_077_CSMS',
  title: 'Invalid ChargePointCertificate Security Event',
  profile: 'Security',
  versions: ['1.6'],
  securityProfile: 3,
  pkiIssuer: true,
  before: 'Booted',
  async run(t) {
    await signChargePointCertificate(t, {
      certificateSigned: 'Rejected',
      validateSigned: (chain, csrKey) => checkIssuedChain(t, chain, csrKey, 'CertificateSigned.req certificateChain (<Signed ChargePointCertificate>)'),
    })
    await t.step('7-8', 'SecurityEventNotification.req type InvalidChargePointCertificate; SecurityEventNotification.conf', () =>
      t.station.send('SecurityEventNotification', { type: 'InvalidChargePointCertificate', timestamp: t.station.now(), techInfo: 'CertificateSigned rejected' }),
    )
  },
})
