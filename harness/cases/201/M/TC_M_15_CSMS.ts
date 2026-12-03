/**
 * TC_M_15_CSMS — Retrieve certificates from Charging Station - V2GCertificateChain
 * OCPP 2.0.1 Edition 4 Part 6, use case M03. Requirement(s) M03.FR.01, M03.FR.05.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredCertificate, getInstalledCertificates, storeInTruststore } from './_pki.ts'

export default defineCase({
  id: 'TC_M_15_CSMS',
  title: 'Retrieve certificates from Charging Station - V2GCertificateChain',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The configured certificate of the Test System, present in its truststore.
    storeInTruststore(t, configuredCertificate('V2GCertificateChain'))
    await t.step(1, 'Execute Reusable State GetInstalledCertificates for certificateType V2GCertificateChain', () =>
      getInstalledCertificates(t, ['V2GCertificateChain']))
  },
})
