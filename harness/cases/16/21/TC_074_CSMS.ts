/**
 * TC_074_CSMS — Update Charge Point Certificate by request of Central System
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.1, Table 180, printed pages 156-157.
 * Feature profile: Security. Prerequisite: the Central System supports security profile 3.
 * Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * Runs on `sp3` (securityProfile: 3) with a standing operator for which the deployment has a
 * certificate issuer (pkiIssuer). The runner's profile 3 configuration already enrolled the
 * Charge Point identity (serial = Charge Point id, organization = vendor) and trusts the issuing
 * root; `<Configured serialNumber>` is therefore the Charge Point id. The ExtendedTriggerMessage.req
 * is asked for through the operator's certificate operation TriggerMessage, which the product
 * sends to a 1.6 station as ExtendedTriggerMessage.
 *
 * Step 5 validations: valid PEM; the client certificate's public key is the CSR's; it is signed by
 * the Certificate Authority ("the configured security algorithm type" is the issuer's: the chain
 * must verify against it; the signature algorithm is noted); subject commonName = configured
 * serialNumber; RSA >= 2048 or ECDSA >= 224 bits. Steps 7-8: reconnection with the new certificate.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { keyInfo } from '../../201/A/tlsProbe.ts'
import { checkIssuedChain, leafOf, signChargePointCertificate } from './_security.ts'

export default defineCase16({
  id: 'TC_074_CSMS',
  title: 'Update Charge Point Certificate by request of Central System',
  profile: 'Security',
  versions: ['1.6'],
  securityProfile: 3,
  pkiIssuer: true,
  before: 'Booted',
  async run(t) {
    const serialNumber = t.station.id
    const renewed = await signChargePointCertificate(t, {
      certificateSigned: 'Accepted',
      validateSigned: (chain, csrKey) => {
        const leaf = leafOf(chain)
        t.assert(leaf !== undefined, 'CertificateSigned.req certificateChain contains valid PEM encoding', { expected: 'PEM X.509 certificate', received: chain.slice(0, 80) })
        checkIssuedChain(t, chain, csrKey, 'CertificateSigned.req certificateChain (client certificate)')
        const commonName = /(?:^|\n)CN=([^\n]+)/.exec(leaf!.subject)?.[1]
        t.equal(commonName, serialNumber, 'client certificate subject commonName (<Configured serialNumber>)')
        const key = keyInfo(leaf!)
        t.note(`Client certificate key: ${key.detail}; issuer: ${leaf!.issuer.replace(/\n/g, ', ')}`)
        if (key.family === 'rsa') t.assert(key.bits >= 2048, 'The public key of the client certificate adheres to the minimal OCPP key length (RSA: 2048)', { expected: '>= 2048', received: key.bits })
        else if (key.family === 'ec') t.assert(key.bits >= 224, 'The public key of the client certificate adheres to the minimal OCPP key length (ECDSA: 224)', { expected: '>= 224', received: key.bits })
        else t.fail('The client certificate key is neither RSA nor ECDSA', { received: key.detail })
      },
    })
    await t.step('7-8', 'The Charge Point disconnects and reconnects with the new certificate; the Central System accepts the connection', async () => {
      await t.station.disconnect()
      const result = await t.station.connect({ clientCert: renewed.pem, clientKey: renewed.key })
      t.assert(result.ok, 'The Central System must accept the incoming connection request using the new certificate', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
      t.station.connection.clientCert = renewed.pem
      t.station.connection.clientKey = renewed.key
    })
  },
})
