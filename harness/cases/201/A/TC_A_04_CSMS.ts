/**
 * TC_A_04_CSMS — TLS - server-side certificate - Valid certificate
 * OCPP 2.0.1 Edition 4 Part 6, printed pages 612-613. Use case A00.
 * Requirements A00.FR.306, .307, .312, .318, .321, .502, .503, .507, .508, .510.
 * Prerequisite: the CSMS supports security profile 2 and/or 3 (this run uses profile 2 over TLS).
 *
 * The Test System side of the TLS handshake (steps 1-4) is performed with node:tls against the
 * CSMS endpoint; the "Tool validations - Step 3" are asserted on what the handshake showed.
 *
 * Cipher suites: the four suites of the script are probed one by one (TLS 1.2, only that suite
 * offered) and all four are required, as the script says ("AND"). The test CSMS presents an RSA
 * and an ECDSA identity (OCPP_TLS_CERT_PATH + OCPP_TLS_ALTERNATE_CERT_PATH, scripts/backend.ts),
 * so every suite is negotiable by a conformant CSMS.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { endpointOf, handshake, keyInfo, unsupportedCipherSuites } from './tlsProbe.ts'


export default defineCase({
  id: 'TC_A_04_CSMS',
  title: 'TLS - server-side certificate - Valid certificate',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    const station = t.csms.station
    const endpoint = endpointOf(station.wsUrl)
    if (!endpoint.tls || !station.caCert) t.blocked('TLS endpoint', `This run targets a plain ws:// endpoint (security profile ${station.securityProfile}); the script needs security profile 2 or 3 (run without --sp 1)`)
    const ca = station.caCert!

    await t.step('1-4', 'TLS handshake: Client Hello; Server Hello with the configured server certificate; Test System validations before finishing the handshake', async () => {
      const session = await handshake(endpoint, { ca })
      t.assert(session.ok, 'The TLS handshake with the CSMS must complete (certificate chain verified against the configured CA)', { expected: 'handshake completed', received: session.error })
      t.assert(session.protocol === 'TLSv1.2' || session.protocol === 'TLSv1.3', 'The CSMS must use TLS version 1.2 or above', { expected: 'TLSv1.2 or TLSv1.3', received: session.protocol })
      const certificate = session.certificate
      t.assert(certificate, 'The CSMS must present a server certificate', { expected: 'X.509 certificate', received: 'none' })
      const cert = certificate!
      t.note(`Negotiated ${session.protocol} ${session.cipher}`)

      // "The received server side certificate must be transmitted in the X.509 format encoded in PEM format."
      // On the wire it is DER; what the Test System checks is that it is a well-formed X.509 certificate
      // that re-encodes as PEM.
      t.assert(/^-----BEGIN CERTIFICATE-----/.test(cert.toString()), 'The server certificate must be an X.509 certificate encodable as PEM', { received: cert.subject })

      const key = keyInfo(cert)
      t.note(`Server certificate key: ${key.detail}`)
      if (key.family === 'rsa') t.assert(key.bits >= 2048, 'When using RSA or DSA the key must be at least 2048 bits long', { expected: '>= 2048', received: key.bits })
      else if (key.family === 'ec') t.assert(key.bits >= 224, 'When using elliptic curve cryptography the key must be at least 224 bits long', { expected: '>= 224', received: key.bits })
      else t.fail('Server certificate key is neither RSA nor EC', { received: key.detail })

      t.assert(/^[0-9A-Fa-f]+$/.test(cert.serialNumber) && /[1-9A-Fa-f]/.test(cert.serialNumber), 'The certificate must include a serial number', { received: cert.serialNumber })

      const commonName = /(?:^|\n)CN=([^\n]+)/.exec(cert.subject)?.[1]
      t.assert(commonName !== undefined, 'The subject field of the certificate must contain a commonName RDN', { received: cert.subject })
      t.equal(commonName?.toLowerCase(), endpoint.host.toLowerCase(), 'certificate subject commonName (FQDN of the endpoint of the server)')

      // Cipher suites, one at a time, TLS 1.2.
      const missing = await unsupportedCipherSuites(endpoint, { ca }, (text) => t.note(text))
      t.assert(missing.length === 0, 'The CSMS must support the cipher suites TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256, TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384, TLS_RSA_WITH_AES_128_GCM_SHA256 and TLS_RSA_WITH_AES_256_GCM_SHA384', {
        expected: 'all four suites negotiate',
        received: `not supported: ${missing.join('; ')}`,
      })
    })

    await t.step('5-6', 'HTTP upgrade request with the username/password combination (security profile 2); CSMS upgrades to a secured WebSocket', async () => {
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must upgrade the connection to a (secured) WebSocket connection', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
    await t.step('7-8', 'BootNotificationRequest (PowerUp); BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('9-10', 'Test System notifies the current state of all connectors; CSMS responds accordingly', () => t.station.notifyAllConnectors())
  },
})
