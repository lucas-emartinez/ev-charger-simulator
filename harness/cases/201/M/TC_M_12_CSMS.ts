/**
 * TC_M_12_CSMS — Retrieve certificates from Charging Station - CSMSRootCertificate
 * OCPP 2.0.1 Edition 4 Part 6, use case M03. Requirement(s) M03.FR.01.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredCertificate, getInstalledCertificates, storeInTruststore } from './_pki.ts'

export default defineCase({
  id: 'TC_M_12_CSMS',
  title: 'Retrieve certificates from Charging Station - CSMSRootCertificate',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The configured certificate of the Test System, present in its truststore.
    storeInTruststore(t, configuredCertificate('CSMSRootCertificate'))
    await t.step(1, 'Execute Reusable State GetInstalledCertificates for certificateType CSMSRootCertificate; hashed with SHA256', () =>
      getInstalledCertificates(t, ['CSMSRootCertificate'], 'SHA256'))
    await t.step(2, 'Execute Reusable State GetInstalledCertificates for certificateType CSMSRootCertificate; hashed with SHA384', () =>
      getInstalledCertificates(t, ['CSMSRootCertificate'], 'SHA384'))
    await t.step(3, 'Execute Reusable State GetInstalledCertificates for certificateType CSMSRootCertificate; hashed with SHA512', () =>
      getInstalledCertificates(t, ['CSMSRootCertificate'], 'SHA512'))
  },
})
