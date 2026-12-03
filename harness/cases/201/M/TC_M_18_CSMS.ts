/**
 * TC_M_18_CSMS — Retrieve certificates from Charging Station - All certificateTypes
 * OCPP 2.0.1 Edition 4 Part 6, use case M03. Requirement(s) M03.FR.01.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configuredCertificate, installedCertificatesResponse, requestInstalledCertificates, storeInTruststore, type CertificateKind } from './_pki.ts'

const KINDS: CertificateKind[] = ['CSMSRootCertificate', 'ManufacturerRootCertificate', 'V2GRootCertificate', 'MORootCertificate', 'V2GCertificateChain']

export default defineCase({
  id: 'TC_M_18_CSMS',
  title: 'Retrieve certificates from Charging Station - All certificateTypes',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    // The Test System's truststore holds one certificate of every type.
    for (const kind of KINDS) storeInTruststore(t, configuredCertificate(kind))
    await t.csmsCall({
      step: '1-2',
      action: 'GetInstalledCertificateIds',
      // Manual Action: Trigger the CSMS to send a GetInstalledCertificateIdsRequest without certificateType.
      trigger: () => requestInstalledCertificates(t),
      validate: (request) => {
        t.absent(request.certificateType, 'GetInstalledCertificateIdsRequest.certificateType')
      },
      // status Accepted; certificateHashDataChain contains the hashData of all certificates in the truststore.
      respond: () => installedCertificatesResponse(t, undefined),
    })
  },
})
