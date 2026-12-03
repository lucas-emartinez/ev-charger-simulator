/**
 * TC_M_21_CSMS — Delete a certificate from a Charging Station - Failed
 * OCPP 2.0.1 Edition 4 Part 6, use case M04. Requirements M04.FR.01, M04.FR.07.
 * Before: State is CertificateInstalled with certificateType CSMSRootCertificate.
 *
 * Same mapping of the Manual Action as TC_M_20_CSMS: the operator lists the station's
 * certificates (step 1) and then deletes one with the hash data the station returned (step 3).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import {
  certificateInstalled,
  configuredCertificate,
  installedCertificatesResponse,
  requestDeleteCertificate,
  requestInstalledCertificates,
} from './_pki.ts'

export default defineCase({
  id: 'TC_M_21_CSMS',
  title: 'Delete a certificate from a Charging Station - Failed',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('before', 'Reusable State CertificateInstalled with certificateType CSMSRootCertificate', () =>
      certificateInstalled(t, configuredCertificate('CSMSRootCertificate')))
    let returned: Record<string, unknown> | undefined
    await t.csmsCall({
      step: '1-2',
      action: 'GetInstalledCertificateIds',
      trigger: () => requestInstalledCertificates(t, ['CSMSRootCertificate']),
      validate: (request) => {
        const types = request.certificateType as string[] | undefined
        t.assert(types === undefined || types.includes('CSMSRootCertificate'), 'GetInstalledCertificateIdsRequest.certificateType must contain CSMSRootCertificate or be omitted', { received: types })
      },
      respond: () => {
        const response = installedCertificatesResponse(t, ['CSMSRootCertificate'], 'SHA256')
        const chain = response.certificateHashDataChain as Array<{ certificateType: string; certificateHashData: Record<string, unknown> }>
        t.equal(chain[0].certificateType, 'CSMSRootCertificate', 'certificateHashDataChain[0].certificateType')
        t.equal(chain[0].certificateHashData.hashAlgorithm, 'SHA256', 'certificateHashDataChain[0].certificateHashData.hashAlgorithm')
        returned = chain[0].certificateHashData
        return response
      },
    })
    await t.csmsCall({
      step: '3-4',
      action: 'DeleteCertificate',
      trigger: () => requestDeleteCertificate(t, returned as Record<string, unknown>),
      validate: (request) => {
        t.equal(request.certificateHashData, returned, 'DeleteCertificateRequest.certificateHashData (the certificateHashData returned at step 2)')
      },
      respond: { status: 'Failed' },
    })
  },
})
