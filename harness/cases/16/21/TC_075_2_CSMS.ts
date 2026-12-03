/**
 * TC_075_2_CSMS — Install a certificate on the Charge Point - CentralSystemRootCertificate
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.1, Table 182, printed pages 158-159.
 * Feature profile: Security. Prerequisite: the Central System supports security profile 2 and/or 3
 * (this run: profile 2). Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * "<Configured root certificate>" is a self-signed root CA generated for the case (the script's
 * note asks for a Root CA certificate). InstallCertificate.req is asked for through the operator's
 * certificate operations; the product installs only a CA the operator enrolled as a trust anchor
 * first, which `installRoot` runs as an EXTRA MANUAL ACTION before step 1. Steps 3-4 have no
 * manual action line; the GetInstalledCertificateIds.req is asked for the same way (operator
 * certificate operation GetInstalledCertificateIds) and the Charge Point reports the certificate
 * installed at step 1.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { configuredRoot, installRoot, installedResponse, requestInstalledCertificates } from './_security.ts'

const KIND = 'CentralSystemRootCertificate'

export default defineCase16({
  id: 'TC_075_2_CSMS',
  title: 'Install a certificate on the Charge Point - CentralSystemRootCertificate',
  profile: 'Security',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const root = configuredRoot(KIND)
    await installRoot(t, { step: '1-2', kind: KIND, pem: root, status: 'Accepted' })
    await t.csmsCall({
      step: '3-4',
      action: 'GetInstalledCertificateIds',
      trigger: () => requestInstalledCertificates(t, KIND),
      validate: (request) => t.equal(request.certificateType, KIND, 'GetInstalledCertificateIds.req certificateType'),
      respond: () => installedResponse(t, KIND),
    })
  },
})
