/**
 * TC_M_19_CSMS — Retrieve certificates from Charging Station - No matching certificate found
 * OCPP 2.0.1 Edition 4 Part 6, use case M03. Requirement(s) M03.FR.01, M03.FR.02.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { requestInstalledCertificates } from './_pki.ts'

export default defineCase({
  id: 'TC_M_19_CSMS',
  title: 'Retrieve certificates from Charging Station - No matching certificate found',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetInstalledCertificateIds',
      // Manual Action: Trigger the CSMS to send a GetInstalledCertificateIdsRequest with certificateType ManufacturerRootCertificate.
      trigger: () => requestInstalledCertificates(t, ['ManufacturerRootCertificate']),
      validate: (request) => {
        t.equal(request.certificateType, ['ManufacturerRootCertificate'], 'GetInstalledCertificateIdsRequest.certificateType')
      },
      // status NotFound; certificateHashDataChain omitted (the truststore has no ManufacturerRootCertificate).
      respond: { status: 'NotFound' },
    })
  },
})
