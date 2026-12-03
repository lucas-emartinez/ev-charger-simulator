/**
 * TC_M_16_CSMS — Retrieve certificates from Charging Station - MORootCertificate
 * OCPP 2.0.1 Edition 4 Part 6, use case M03. Requirement(s) M03.FR.01.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredCertificate, getInstalledCertificates, storeInTruststore } from './_pki.ts'

export default defineCase({
  id: 'TC_M_16_CSMS',
  title: 'Retrieve certificates from Charging Station - MORootCertificate',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The configured certificate of the Test System, present in its truststore.
    storeInTruststore(t, configuredCertificate('MORootCertificate'))
    await t.step(1, 'Execute Reusable State GetInstalledCertificates for certificateType MORootCertificate', () =>
      getInstalledCertificates(t, ['MORootCertificate']))
  },
})
