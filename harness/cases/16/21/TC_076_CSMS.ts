/**
 * TC_076_CSMS — Delete a specific certificate from the Charge Point
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.1, Table 183, printed pages 159-160.
 * Feature profile: Security. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * Steps 1-8 are repeated for each hash algorithm (SHA256, SHA384, SHA512), labelled "(SHA256)"
 * and so on. "CentralSystemRootCertificate 2" is a self-signed root CA generated for the case and
 * installed again in every round. The OCTT's requests to the Central System are operator requests
 * through the product's certificate operations: install (1-2); "delete the just installed
 * certificate", which in the product is a GetInstalledCertificateIds (3-4) followed by a
 * DeleteCertificate (5-6) with the certificateHashData the Charge Point reported at step 4 (the
 * operator has no delete-by-type action). Step 5 validations: hashAlgorithm equals the one returned
 * at step 4, and every field of certificateHashData equals the Test System's own calculation for
 * the installed certificate. Steps 7-8 are optional for the Central System and not requested.
 *
 * The product's DeleteCertificate takes the certificateHashData from the operator and never
 * computes it (nor picks the hashAlgorithm from step 4): the harness passes the hash data the
 * Charge Point reported at step 4, so the Step 5 validations show that the CSMS relays it. The
 * adapter records the operation as PASS-THROUGH and the report counts the case as such.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { certificateHashData } from '../../../src/station/cert.ts'
import { configuredRoot, installRoot, installedResponse, requestInstalledCertificates, samePem, type HashAlgorithm } from './_security.ts'

type Json = Record<string, unknown>

const KIND = 'CentralSystemRootCertificate'
const ALGORITHMS: HashAlgorithm[] = ['SHA256', 'SHA384', 'SHA512']

export default defineCase16({
  id: 'TC_076_CSMS',
  title: 'Delete a specific certificate from the Charge Point',
  profile: 'Security',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const root = configuredRoot(KIND)
    for (const algorithm of ALGORITHMS) {
      const label = `(${algorithm})`
      await installRoot(t, { step: `1-2 ${label}`, kind: KIND, pem: root, status: 'Accepted', certificateLabel: 'CentralSystemRootCertificate 2' })
      let returned: Json | undefined
      await t.csmsCall({
        step: `3-4 ${label}`,
        action: 'GetInstalledCertificateIds',
        trigger: () => requestInstalledCertificates(t, KIND),
        respond: () => {
          const response = installedResponse(t, KIND, algorithm)
          returned = ((response.certificateHashData as Json[] | undefined) ?? [])[0]
          return response
        },
      })
      if (!returned) throw new Error('The Test System reported no installed CentralSystemRootCertificate at step 4')
      const own = certificateHashData(root, undefined, algorithm)
      await t.csmsCall({
        step: `5-6 ${label}`,
        action: 'DeleteCertificate',
        trigger: () => t.csms.certificateOperation('DeleteCertificate', { certificateHashData: returned as Json }),
        validate: (request) => {
          const hash = (request.certificateHashData ?? {}) as Json
          t.equal(hash.hashAlgorithm, returned!.hashAlgorithm, 'DeleteCertificate.req certificateHashData.hashAlgorithm (equal to the hashAlgorithm returned at step 4)')
          t.equal(String(hash.issuerNameHash ?? '').toLowerCase(), own.issuerNameHash.toLowerCase(), 'DeleteCertificate.req certificateHashData.issuerNameHash (OCTT calculation)')
          t.equal(String(hash.issuerKeyHash ?? '').toLowerCase(), own.issuerKeyHash.toLowerCase(), 'DeleteCertificate.req certificateHashData.issuerKeyHash (OCTT calculation)')
          t.equal(String(hash.serialNumber ?? '').toLowerCase().replace(/^0+/, ''), own.serialNumber.toLowerCase().replace(/^0+/, ''), 'DeleteCertificate.req certificateHashData.serialNumber (OCTT calculation)')
        },
        respond: () => {
          const model = t.station.model
          model.certificates = model.certificates.filter((c) => !(c.certificateType === KIND && samePem(c.pem, root)))
          return { status: 'Accepted' }
        },
      })
    }
  },
})
