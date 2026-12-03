/**
 * TC_C_51_CSMS — Authorization using Contract Certificates 15118 - Online - Local contract certificate validation - Rejected
 * OCPP 2.0.1 Edition 4 Part 6, printed page 672. Use case C07. Requirement C07.FR.16.
 * Before: State is EVConnectedPreSession.
 *
 * Prerequisites, as configured here (see _iso15118.ts):
 *   - the configured idToken is known by the CSMS as valid (the runner registers valid_idtoken);
 *   - the contract certificate is revoked: the Test System OCSP service answers "revoked" for it.
 *     Step 3 of the printed script says the service "responds that certificate is valid", which
 *     contradicts this prerequisite and the expected certificateStatus CertificateRevoked; the
 *     service follows the prerequisite;
 *   - iso15118CertificateHashData has a responder URL that points to the Test System OCSP service;
 *   - the CSMS has no cached OCSP response for the contract certificate (none was ever given).
 * The launcher's deployment trusts the station's local eMAID binding for pool operators
 * (`trust_station_contract_binding`, see _iso15118.ts). This case does not depend on it: the
 * revoked status the OCSP service answers is decided whatever the binding (the case PASSed on
 * the reference CSMS both without and with that opt-in), so it is not an extra manual action here.
 *
 * Post scenario validation ("Charging Station does not send TransactionEventRequest with
 * triggerReason Authorized or chargingState Charging") is a constraint on the Test System: the
 * script ends after step 4 and the Test System sends nothing more.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { assertValidOcspRequests, contractCertificateSetup } from './_iso15118.ts'

export default defineCase({
  id: 'TC_C_51_CSMS',
  title: 'Authorization using Contract Certificates 15118 - Online - Local contract certificate validation - Rejected',
  profile: 'ISO 15118',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  pkiIssuer: true,
  async run(t) {
    const token = t.cfg.validIdToken
    const setup = await contractCertificateSetup(t, token.idToken, { revoked: ['contract'] })
    try {
      const response = await t.step('1-4', 'AuthorizeRequest with valid_idtoken and iso15118CertificateHashData of the (revoked) chain; the CSMS checks it with the OCSP service; AuthorizeResponse', () =>
        t.station.send('Authorize', { idToken: token, iso15118CertificateHashData: setup.chain.hashData }),
      )
      await t.step(2, 'The CSMS sends an OCSP request to the responder URL of iso15118CertificateHashData', async () => {
        const requests = assertValidOcspRequests(t, setup, 'iso15118CertificateHashData', response)
        t.assert(requests.some((request) => request.answers.some(({ member, status }) => member === 'contract' && status === 'revoked')), 'The Test System OCSP service must have answered "revoked" for the contract certificate', {
          expected: 'contract: revoked',
          received: requests.map((request) => request.answers.map(({ member, status }) => `${member}: ${status}`).join(', ') || request.status),
        })
      })
      await t.step(4, 'AuthorizeResponse', async () => {
        t.equal(t.get(response, 'idTokenInfo.status'), 'Invalid', 'AuthorizeResponse.idTokenInfo.status')
        t.equal(t.get(response, 'certificateStatus'), 'CertificateRevoked', 'AuthorizeResponse.certificateStatus')
      })
    } finally {
      setup.release()
    }
  },
})
