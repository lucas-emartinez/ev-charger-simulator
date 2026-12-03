/**
 * TC_M_05_CSMS — Install CA certificate - Failed
 * OCPP 2.0.1 Edition 4 Part 6, use case M05. Requirement(s) M05.FR.01, M05.FR.03.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { isPemCertificate } from '../../../src/station/cert.ts'
import { configuredCertificate, requestInstallCertificate } from './_pki.ts'

export default defineCase({
  id: 'TC_M_05_CSMS',
  title: 'Install CA certificate - Failed',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const certificate = configuredCertificate('CSMSRootCertificate')
    await t.csmsCall({
      step: '1-2',
      action: 'InstallCertificate',
      // Manual Action: Trigger the CSMS to send an InstallCertificateRequest with certificateType CSMSRootCertificate.
      trigger: () => requestInstallCertificate(t, certificate),
      validate: (request) => {
        t.equal(request.certificateType, 'CSMSRootCertificate', 'InstallCertificateRequest.certificateType')
        t.assert(isPemCertificate(request.certificate), 'InstallCertificateRequest.certificate must contain a certificate', { received: request.certificate })
      },
      respond: { status: 'Failed' },
    })
  },
})
