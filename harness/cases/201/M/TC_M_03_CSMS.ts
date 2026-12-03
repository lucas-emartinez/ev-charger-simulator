/**
 * TC_M_03_CSMS — Install CA certificate - V2GRootCertificate
 * OCPP 2.0.1 Edition 4 Part 6, use case M05. Requirement M05.FR.01.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { certificateInstalled, configuredCertificate } from './_pki.ts'

export default defineCase({
  id: 'TC_M_03_CSMS',
  title: 'Install CA certificate - V2GRootCertificate',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const certificate = configuredCertificate('V2GRootCertificate')
    await t.step(1, 'Execute Reusable State CertificateInstalled for certificateType V2GRootCertificate', () => certificateInstalled(t, certificate))
    t.assert(
      t.station.model.certificates.some((c) => c.certificateType === 'V2GRootCertificate'),
      'Post scenario: the certificate of the specified certificateType is stored at the Charging Station',
    )
  },
})
