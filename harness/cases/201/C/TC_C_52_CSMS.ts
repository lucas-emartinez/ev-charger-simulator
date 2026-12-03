/**
 * TC_C_52_CSMS — Authorization using Contract Certificates 15118 - Online - Central contract certificate validation - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 673. Use case C07. Requirements C07.FR.04, C07.FR.05.
 * Before: State is EVConnectedPreSession.
 *
 * Prerequisites, as configured here (see _iso15118.ts):
 *   - the configured idToken is known by the CSMS as valid (the runner registers valid_idtoken);
 *   - the contract certificate is signed (through two MO sub-CAs) by the V2G root configured at the
 *     CSMS as the operator's V2G trust anchor;
 *   - the contract certificate has a responder URL (AIA id-ad-ocsp) that points to the Test System
 *     OCSP service, which answers "good";
 *   - the CSMS has no cached OCSP response for the contract certificate (none was ever given).
 * iso15118CertificateHashData is absent, so the CSMS has to compute the CertIDs itself.
 */
import { X509Certificate } from 'node:crypto'
import { defineCase } from '../../../src/dsl/define.ts'
import { assertValidOcspRequests, contractCertificateSetup } from './_iso15118.ts'

export default defineCase({
  id: 'TC_C_52_CSMS',
  title: 'Authorization using Contract Certificates 15118 - Online - Central contract certificate validation - Accepted',
  profile: 'ISO 15118',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  pkiIssuer: true,
  async run(t) {
    const token = t.cfg.validIdToken
    const setup = await contractCertificateSetup(t, token.idToken)
    try {
      const response = await t.step('1-4', 'AuthorizeRequest with valid_idtoken and the contract certificate chain (PEM) in certificate, iso15118CertificateHashData absent; the CSMS checks it with the OCSP service; AuthorizeResponse', () =>
        t.station.send('Authorize', { idToken: token, certificate: setup.chain.chainPem }),
      )
      await t.step(2, 'The CSMS sends an OCSP request to the responder URL of certificate', async () => {
        assertValidOcspRequests(t, setup, 'certificate', response)
      })
      await t.step(3, 'The request is valid AND key type = ECDSA AND the certificate chain contains at least one subCA', async () => {
        const leaf = new X509Certificate(setup.chain.contract.pem)
        t.equal(leaf.publicKey.asymmetricKeyType, 'ec', 'key type of the certificate (ECDSA)')
        const subCas = setup.chain.subCas.filter((ca) => new X509Certificate(ca.pem).ca && setup.chain.chainPem.includes(ca.pem))
        t.assert(subCas.length >= 1, 'The certificate chain must contain at least one subCA', { expected: '>= 1 subCA', received: subCas.length })
      })
      await t.step(4, 'AuthorizeResponse', async () => {
        t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'AuthorizeResponse.idTokenInfo.status')
        t.equal(t.get(response, 'certificateStatus'), 'Accepted', 'AuthorizeResponse.certificateStatus')
      })
      await t.step('5-6', 'TransactionEventRequest triggerReason Authorized; TransactionEventResponse', async () => {
        const event = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized', idToken: token })
        t.equal(t.get(event, 'idTokenInfo.status'), 'Accepted', 'TransactionEventResponse.idTokenInfo.status')
      })
      await t.step('5 (second)', 'Execute Reusable State EnergyTransferStarted', async () => {
        t.state.current = 'Authorized' // the transaction was authorized in step 5-6
        await t.state.energyTransferStarted()
      })
    } finally {
      setup.release()
    }
  },
})
