/**
 * TC_A_07_CSMS — TLS - Client-side certificate - valid certificate
 * OCPP 2.0.1 Edition 4 Part 6, printed page 616 (PDF 618). Use case A00.
 * Requirements A00.FR.409, .410, .415, .416, .421. Prerequisite: the CSMS supports security profile 3.
 *
 * Runs on the `sp3` instance (securityProfile: 3). Configuration done by the runner through
 * the product's REST API: station identity enrolled, the test station CA trusted, profile 3
 * activated with the "<Configured client certificate>" (t.cfg.clientCertificate).
 * Steps 1-4 (TLS handshake with the client certificate) are performed with node:tls; the
 * "Tool validations - Step 3" are asserted on that handshake. Step 9 sends StatusNotification
 * and NotifyEvent(AvailabilityState), as the script lists both messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { endpointOf, handshake, unsupportedCipherSuites } from './tlsProbe.ts'

export default defineCase({
  id: 'TC_A_07_CSMS',
  title: 'TLS - Client-side certificate - valid certificate',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  securityProfile: 3,
  async run(t) {
    const station = t.csms.station
    const endpoint = endpointOf(station.wsUrl)
    const client = t.cfg.clientCertificate
    if (!client || !station.caCert) throw new Error('Security profile 3 configuration missing (client certificate or CSMS CA)')
    const ca = station.caCert

    await t.step('1-4', 'TLS handshake presenting the configured client certificate; Test System validations before finishing the handshake', async () => {
      const session = await handshake(endpoint, { ca, cert: client.pem, key: client.key })
      t.assert(session.ok, 'The CSMS must complete the TLS handshake with the configured client certificate', { expected: 'handshake completed', received: session.error })
      t.assert(session.protocol === 'TLSv1.2' || session.protocol === 'TLSv1.3', 'The CSMS must use TLS version 1.2 or above', { expected: 'TLSv1.2 or TLSv1.3', received: session.protocol })
      t.note(`Negotiated ${session.protocol} ${session.cipher}`)
      const missing = await unsupportedCipherSuites(endpoint, { ca, cert: client.pem, key: client.key }, (text) => t.note(text))
      t.assert(missing.length === 0, 'The CSMS must support the cipher suites TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256, TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384, TLS_RSA_WITH_AES_128_GCM_SHA256 and TLS_RSA_WITH_AES_256_GCM_SHA384', {
        expected: 'all four suites negotiate',
        received: `not supported: ${missing.join('; ')}`,
      })
    })
    await t.step('5-6', 'HTTP upgrade request over the mutually authenticated TLS connection; CSMS upgrades to a secured WebSocket', async () => {
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must upgrade the connection to a (secured) WebSocket connection', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
    await t.step('7-8', 'BootNotificationRequest reason PowerUp with the configured model and vendorName; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('9-10', 'StatusNotification and NotifyEvent (AvailabilityState) for all connectors; CSMS responds accordingly', async () => {
      t.station.notifyEventForStatus = true
      await t.station.notifyAllConnectors()
    })
  },
})
