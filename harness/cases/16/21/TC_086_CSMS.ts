/**
 * TC_086_CSMS — TLS - server-side certificate - Valid certificate
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.1, Table 191, printed pages 168-169.
 * Feature profile: Security. Prerequisite: the Central System supports security profile 2 and/or 3
 * (this run uses profile 2). Before: "The OCTT closes the connection": the case starts disconnected.
 *
 * Steps 1-4 (the Charge Point side of the TLS handshake) are performed with node:tls against the
 * Central System endpoint (cases/201/A/tlsProbe.ts, shared with TC_A_04); the "Tool validations -
 * Step 2" are asserted on that handshake. The four cipher suites are probed one by one (TLS 1.2,
 * only that suite offered) and all four are required ("AND"). Profile 2: the HTTP upgrade carries
 * the username/password; no client certificate is sent.
 */
import type { X509Certificate } from 'node:crypto'
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { endpointOf, handshake, keyInfo, unsupportedCipherSuites } from '../../201/A/tlsProbe.ts'

export default defineCase16({
  id: 'TC_086_CSMS',
  title: 'TLS - server-side certificate - Valid certificate',
  profile: 'Security',
  versions: ['1.6'],
  async run(t) {
    const station = t.csms.station
    const endpoint = endpointOf(station.wsUrl)
    if (!endpoint.tls || !station.caCert) t.blocked('TLS endpoint', `This run targets a plain ws:// endpoint (security profile ${station.securityProfile}); the script needs security profile 2 or 3 (run without --sp 1)`)
    const ca = station.caCert!

    await t.step('1-4', 'TLS handshake: Client Hello; Server Hello with the configured server certificate; validations before finishing the handshake', async () => {
      const session = await handshake(endpoint, { ca })
      t.assert(session.ok, 'The TLS handshake with the Central System must complete (certificate chain verified against the configured CA)', { expected: 'handshake completed', received: session.error })
      t.assert(session.protocol === 'TLSv1.2' || session.protocol === 'TLSv1.3', 'The Central System must use TLS version 1.2 or above', { expected: 'TLSv1.2 or TLSv1.3', received: session.protocol })
      t.assert(session.certificate, 'The Central System must present a server certificate', { expected: 'X.509 certificate', received: 'none' })
      t.note(`Negotiated ${session.protocol} ${session.cipher}`)
      // The CSMS may present a different certificate per key type (EC for TLS 1.3 and the ECDSA
      // suites, RSA for the TLS_RSA suites): every certificate it presents must pass the checks.
      const presented = new Map<string, { certificate: X509Certificate; where: string[] }>()
      const collect = (certificate: X509Certificate, where: string) => {
        const entry = presented.get(certificate.fingerprint256) ?? { certificate, where: [] }
        entry.where.push(where)
        presented.set(certificate.fingerprint256, entry)
      }
      collect(session.certificate!, `default handshake (${session.protocol} ${session.cipher})`)
      const missing = await unsupportedCipherSuites(endpoint, { ca }, (text) => t.note(text), collect)
      for (const { certificate: cert, where } of presented.values()) {
        const label = `server certificate ${cert.subject.replace(/\n/g, ', ')} (presented in ${where.join('; ')})`
        // On the wire the certificate is DER; the check is that it is a well-formed X.509 certificate that encodes as PEM.
        t.assert(/^-----BEGIN CERTIFICATE-----/.test(cert.toString()), `The received ${label} must be an X.509 certificate encoded in PEM format`, { received: cert.subject })
        const key = keyInfo(cert)
        t.note(`${label}: key ${key.detail}`)
        if (key.family === 'rsa') t.assert(key.bits >= 2048, `${label}: when using RSA or DSA the key must be at least 2048 bits long`, { expected: '>= 2048', received: key.bits })
        else if (key.family === 'ec') t.assert(key.bits >= 224, `${label}: when using elliptic curve cryptography the key must be at least 224 bits long`, { expected: '>= 224', received: key.bits })
        else t.fail(`${label}: key is neither RSA nor EC`, { received: key.detail })
        t.assert(/^[0-9A-Fa-f]+$/.test(cert.serialNumber) && /[1-9A-Fa-f]/.test(cert.serialNumber), `${label} must include a serial number`, { received: cert.serialNumber })
        const commonName = /(?:^|\n)CN=([^\n]+)/.exec(cert.subject)?.[1]
        t.assert(commonName !== undefined, `The subject field of the ${label} must contain a commonName RDN`, { received: cert.subject })
        t.equal(commonName?.toLowerCase(), endpoint.host.toLowerCase(), `${label}: subject commonName (FQDN of the endpoint of the server)`)
      }
      t.assert(missing.length === 0, 'The Central System must support the cipher suites TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256, TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384, TLS_RSA_WITH_AES_128_GCM_SHA256 and TLS_RSA_WITH_AES_256_GCM_SHA384', {
        expected: 'all four suites negotiate',
        received: `not supported: ${missing.join('; ')}`,
      })
    })
    await t.step('5-6', 'HTTP upgrade request with the username/password combination (security profile 2); the Central System upgrades to a secured WebSocket', async () => {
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
