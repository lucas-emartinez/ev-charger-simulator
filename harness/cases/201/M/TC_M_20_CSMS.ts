/**
 * TC_M_20_CSMS — Delete a certificate from a Charging Station - Success
 * OCPP 2.0.1 Edition 4 Part 6, use case M04. Requirements M04.FR.01, M04.FR.07.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 *
 * The script has one Manual Action ("Request the CSMS to send a DeleteCertificateRequest") that
 * makes the CSMS send GetInstalledCertificateIds (step 2) and then DeleteCertificate (step 4).
 * The product's operator API has no single "delete certificate by type" action: the operator
 * lists the station's certificates (GetInstalledCertificateIds) and deletes one by the hash data
 * the station returned (DeleteCertificate). Each of the two requests is therefore triggered by
 * the operator call that produces it, the second with the hash data returned at step 3.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import {
  certificateInstalled,
  configuredCertificate,
  deleteFromTruststore,
  installedCertificatesResponse,
  requestDeleteCertificate,
  requestInstalledCertificates,
  type HashAlgorithm,
} from './_pki.ts'

const ALGORITHMS: HashAlgorithm[] = ['SHA256', 'SHA384', 'SHA512']

export default defineCase({
  id: 'TC_M_20_CSMS',
  title: 'Delete a certificate from a Charging Station - Success',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    t.note('Steps 1-5 are repeated for each hash algorithm (SHA256, SHA384, SHA512), as the script says; each round installs the same configured CSMSRootCertificate')
    const certificate = configuredCertificate('CSMSRootCertificate')
    for (const algorithm of ALGORITHMS) {
      const label = `(${algorithm})`
      await t.step(`1 ${label}`, 'CertificateInstalled with certificateType CSMSRootCertificate', () => certificateInstalled(t, certificate))
      let returned: Record<string, unknown> | undefined
      await t.csmsCall({
        step: `2-3 ${label}`,
        action: 'GetInstalledCertificateIds',
        trigger: () => requestInstalledCertificates(t, ['CSMSRootCertificate']),
        validate: (request) => {
          const types = request.certificateType as string[] | undefined
          t.assert(types === undefined || types.includes('CSMSRootCertificate'), 'GetInstalledCertificateIdsRequest.certificateType must contain CSMSRootCertificate or be omitted', { received: types })
        },
        respond: () => {
          const response = installedCertificatesResponse(t, ['CSMSRootCertificate'], algorithm)
          const chain = response.certificateHashDataChain as Array<{ certificateType: string; certificateHashData: Record<string, unknown> }>
          t.equal(chain[0].certificateType, 'CSMSRootCertificate', 'certificateHashDataChain[0].certificateType')
          t.equal(chain[0].certificateHashData.hashAlgorithm, algorithm, 'certificateHashDataChain[0].certificateHashData.hashAlgorithm')
          returned = chain[0].certificateHashData
          return response
        },
      })
      await t.csmsCall({
        step: `4-5 ${label}`,
        action: 'DeleteCertificate',
        trigger: () => requestDeleteCertificate(t, returned as Record<string, unknown>),
        validate: (request) => {
          t.equal(request.certificateHashData, returned, 'DeleteCertificateRequest.certificateHashData (the certificateHashData returned at step 3)')
        },
        respond: (request) => deleteFromTruststore(t, request),
      })
      t.equal(t.station.model.certificates.some((c) => c.certificateType === 'CSMSRootCertificate'), false, 'DeleteCertificateResponse.status Accepted removed the certificate from the Test System truststore')
    }
  },
})
