/**
 * TC_A_08_CSMS — TLS - Client-side certificate - Invalid certificate
 * OCPP 2.0.1 Edition 4 Part 6, printed page 618 (PDF 620). Use case A00.
 * Requirements A00.FR.405, .407, .409, .410. Prerequisite: the CSMS supports security profile 3.
 *
 * "This testcase can be executed multiple times, using different kinds of invalid
 * certificates": steps 1-4 are executed for each of the three kinds the script names
 * (unknown certificate, expired certificate, commonName different from the station serial),
 * then steps 5-14 once with the configured (valid) client certificate.
 * "The CSMS deems the client certificate invalid and terminates the connection" is checked as
 * "no WebSocket connection is established": the CSMS may end it during the TLS handshake (an
 * untrusted or expired chain) or refuse the HTTP upgrade (a trusted certificate that does not
 * belong to the station); the report says which.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { makeCa, makeLeaf } from '../../../src/pki/testPki.ts'

export default defineCase({
  id: 'TC_A_08_CSMS',
  title: 'TLS - Client-side certificate - Invalid certificate',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  securityProfile: 3,
  async run(t) {
    const stationCa = t.cfg.stationCa
    if (!stationCa || !t.cfg.clientCertificate) throw new Error('Security profile 3 configuration missing (station CA or client certificate)')
    const organization = t.cfg.vendorName
    const invalid = [
      { kind: 'unknown certificate (issued by a CA the CSMS does not trust)', certificate: makeLeaf(t.station.id, makeCa('Harness Unknown CA'), { organization, clientAuth: true }) },
      {
        kind: 'expired certificate',
        certificate: makeLeaf(t.station.id, stationCa, { organization, clientAuth: true, notBefore: new Date(Date.now() - 10 * 86_400_000), notAfter: new Date(Date.now() - 86_400_000) }),
      },
      { kind: 'commonName different from the serial number of the Charging Station', certificate: makeLeaf(`X${t.station.id}`, stationCa, { organization, clientAuth: true }) },
    ]
    for (const [index, entry] of invalid.entries()) {
      await t.step(`1-4 (${index + 1}: ${entry.kind})`, 'TLS handshake with the configured invalid client certificate; the CSMS terminates the connection', async () => {
        const result = await t.station.connect({ clientCert: entry.certificate.pem, clientKey: entry.certificate.key })
        if (result.ok) {
          await t.station.disconnect()
          t.fail(`The CSMS must terminate the connection when the client certificate is invalid (${entry.kind})`, {
            expected: 'connection terminated',
            received: 'HTTP 101 Switching Protocols',
          })
        }
        t.note(`Invalid certificate (${entry.kind}): ${result.httpStatus ? `HTTP upgrade refused with ${result.httpStatus}` : `connection ended: ${result.error}`}`)
      })
    }
    await t.step('5-10', 'TLS handshake with the configured client certificate; HTTP upgrade; CSMS upgrades to a secured WebSocket', async () => {
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must upgrade the connection with the configured (valid) client certificate', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
    await t.step('11-12', 'BootNotificationRequest reason PowerUp; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('13-14', 'StatusNotification and NotifyEvent (AvailabilityState) for all connectors; CSMS responds accordingly', async () => {
      t.station.notifyEventForStatus = true
      await t.station.notifyAllConnectors()
    })
  },
})
