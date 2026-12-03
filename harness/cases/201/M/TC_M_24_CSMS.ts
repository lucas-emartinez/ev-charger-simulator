/**
 * TC_M_24_CSMS — Get Charging Station Certificate status - Success
 * OCPP 2.0.1 Edition 4 Part 6, use case M06. Requirements M06.FR.01, M06.FR.02, M06.FR.03, M06.FR.08, M06.FR.09.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 *
 * The script assumes a CSMS that can obtain OCSP status for the configured V2G chain. In the
 * product that status comes from signed OCSP evidence retained for the operator (it never
 * contacts an OCSP responder that was not permitted), so the Test System side of the setup is:
 * a V2G chain Root -> SubCA1 -> SubCA2, the root enrolled as V2G trust anchor and one signed
 * OCSP response per SubCA retained through the operator API. Then step 1 is the station's.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { certificateHashData } from '../../../src/station/cert.ts'
import { enrollTrustAnchor, isSuccessfulOcspResponse, makeCa, makeOcspResponse, retainOcspEvidence } from './_pki.ts'

export default defineCase({
  id: 'TC_M_24_CSMS',
  title: 'Get Charging Station Certificate status - Success',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const root = makeCa('Harness V2G Root')
    const sub1 = makeCa('Harness V2G SubCA 1', root)
    const sub2 = makeCa('Harness V2G SubCA 2', sub1)
    await t.step('setup', 'CSMS side: V2G root trusted and signed OCSP evidence retained for each SubCA of the configured chain', async () => {
      await enrollTrustAnchor(t, { kind: 'V2GRootCertificate', pem: root.pem })
      await retainOcspEvidence(t, sub1.pem + root.pem, makeOcspResponse(sub1, root))
      await retainOcspEvidence(t, sub2.pem + sub1.pem + root.pem, makeOcspResponse(sub2, sub1))
    })
    // ocspRequestData: hashes of the SubCAs of the configured (V2G) certificate chain.
    const requests = [
      { subject: sub1, issuer: root },
      { subject: sub2, issuer: sub1 },
    ]
    for (const [index, { subject, issuer }] of requests.entries()) {
      await t.step(`1-2 (SubCA ${index + 1})`, 'GetCertificateStatusRequest with ocspRequestData of the SubCA; GetCertificateStatusResponse', async () => {
        const response = await t.station.send('GetCertificateStatus', {
          ocspRequestData: { ...certificateHashData(subject.pem, issuer.pem, 'SHA256'), responderURL: 'http://ocsp.harness.invalid/v2g' },
        })
        t.equal(response.status, 'Accepted', 'GetCertificateStatusResponse.status')
        t.present(response.ocspResult, 'GetCertificateStatusResponse.ocspResult')
        const der = Buffer.from(String(response.ocspResult), 'base64')
        t.assert(der.length > 0 && isSuccessfulOcspResponse(der), 'GetCertificateStatusResponse.ocspResult must be a base64 encoded DER OCSPResponse (RFC 6960)', {
          expected: 'base64(DER OCSPResponse, status successful)',
          received: String(response.ocspResult).slice(0, 80),
        })
      })
    }
  },
})
