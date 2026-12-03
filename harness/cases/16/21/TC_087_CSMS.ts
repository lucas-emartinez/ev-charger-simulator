/**
 * TC_087_CSMS — TLS - Client-side certificate - valid certificate
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.1, Table 192, printed page 169.
 * Feature profile: Security. Prerequisite: the Central System supports security profile 3.
 * Before: "The OCTT closes the connection": the case starts disconnected.
 *
 * Runs on the `sp3` instance (securityProfile: 3). The runner configures it as an operator does
 * in the product: station certificate identity enrolled, the test station CA trusted, profile 3
 * activated with the Charge Point's client certificate. Steps 1-4 (TLS handshake presenting that
 * certificate) are performed with node:tls (cases/201/A/tlsProbe.ts); the "Tool validations -
 * Step 3" are asserted on it, the four cipher suites probed one by one and all required.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { endpointOf, handshake, unsupportedCipherSuites } from '../../201/A/tlsProbe.ts'

export default defineCase16({
  id: 'TC_087_CSMS',
  title: 'TLS - Client-side certificate - valid certificate',
  profile: 'Security',
  versions: ['1.6'],
  securityProfile: 3,
  async run(t) {
    const station = t.csms.station
    const endpoint = endpointOf(station.wsUrl)
    const cert = t.station.connection.clientCert
    const key = t.station.connection.clientKey
    if (!cert || !key || !station.caCert) throw new Error('Security profile 3 configuration missing (client certificate or Central System CA)')
    const ca = station.caCert

    await t.step('1-4', 'TLS handshake presenting the client certificate; validations before finishing the handshake', async () => {
      const session = await handshake(endpoint, { ca, cert, key })
      t.assert(session.ok, 'The Central System must complete the TLS handshake with the client certificate', { expected: 'handshake completed', received: session.error })
      t.assert(session.protocol === 'TLSv1.2' || session.protocol === 'TLSv1.3', 'The Central System must use TLS version 1.2 or above', { expected: 'TLSv1.2 or TLSv1.3', received: session.protocol })
      t.note(`Negotiated ${session.protocol} ${session.cipher}`)
      const missing = await unsupportedCipherSuites(endpoint, { ca, cert, key }, (text) => t.note(text))
      t.assert(missing.length === 0, 'The Central System must support the cipher suites TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256, TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384, TLS_RSA_WITH_AES_128_GCM_SHA256 and TLS_RSA_WITH_AES_256_GCM_SHA384', {
        expected: 'all four suites negotiate',
        received: `not supported: ${missing.join('; ')}`,
      })
    })
    await t.step('5-6', 'HTTP upgrade request over the mutually authenticated TLS connection; the Central System upgrades to a secured WebSocket', async () => {
      const result = await t.station.connect()
      t.assert(result.ok, 'The Central System must upgrade the connection to a (secured) WebSocket connection', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
    await t.step('7-8', 'BootNotification.req; BootNotification.conf', () => t.station.boot())
    await t.step('9-10', 'StatusNotification.req per connector and connectorId=0; StatusNotification.conf', () => t.station.notifyAllConnectors())
  },
})
