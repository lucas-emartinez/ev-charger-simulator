/**
 * TC_C_50_CSMS — Authorization using Contract Certificates 15118 - Online - Local contract certificate validation - Accepted
 * OCPP 2.0.1 Edition 4 Part 6, printed page 671. Use case C07. Requirement C07.FR.04.
 * Before: State is EVConnectedPreSession.
 *
 * Prerequisites, as configured here (see _iso15118.ts):
 *   - the configured eMAID is known by the CSMS as valid: registered in the operator's token list;
 *   - the configured contract certificate is valid and its CN equals the eMAID: generated for this
 *     case, the Test System OCSP service answers "good" for every certificate of the chain;
 *   - iso15118CertificateHashData has a responder URL that points to the Test System OCSP service;
 *   - the CSMS has no cached OCSP response for the contract certificate (none was ever given).
 * EXTRA MANUAL ACTION (not in the script): the operator's deployment trusts the station's local
 * eMAID binding (`trust_station_contract_binding`, see _iso15118.ts). Hash data carries no subject,
 * so without that opt-in the CSMS cannot tie the eMAID to the unseen contract certificate and
 * answers ContractCancelled/Invalid by design.
 */
import { randomBytes } from 'node:crypto'
import { defineCase } from '../../../src/dsl/define.ts'
import type { IdToken } from '../../../src/station/model.ts'
import { assertValidOcspRequests, contractCertificateSetup, stationLocalContractBinding } from './_iso15118.ts'

export default defineCase({
  id: 'TC_C_50_CSMS',
  title: 'Authorization using Contract Certificates 15118 - Online - Local contract certificate validation - Accepted',
  profile: 'ISO 15118',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  pkiIssuer: true,
  async run(t) {
    const emaid: IdToken = { idToken: `ARMOBC${randomBytes(4).toString('hex').toUpperCase()}`, type: 'eMAID' }
    await t.csms.registerIdToken(emaid, 'configured eMAID')
    await stationLocalContractBinding(t, 'before 1')
    const setup = await contractCertificateSetup(t, emaid.idToken)
    try {
      const response = await t.step('1-4', 'AuthorizeRequest with the configured eMAID and iso15118CertificateHashData of the configured chain; the CSMS checks it with the OCSP service; AuthorizeResponse', () =>
        t.station.send('Authorize', { idToken: emaid, iso15118CertificateHashData: setup.chain.hashData }),
      )
      await t.step(2, 'The CSMS sends an OCSP request to the responder URL of iso15118CertificateHashData', async () => {
        assertValidOcspRequests(t, setup, 'iso15118CertificateHashData', response)
      })
      await t.step(4, 'AuthorizeResponse', async () => {
        t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'AuthorizeResponse.idTokenInfo.status')
        t.equal(t.get(response, 'certificateStatus'), 'Accepted', 'AuthorizeResponse.certificateStatus')
      })
      await t.step('5-6', 'TransactionEventRequest triggerReason Authorized with the eMAID; TransactionEventResponse', async () => {
        const event = await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'Authorized', idToken: emaid })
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
