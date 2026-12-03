/**
 * TC_A_06_CSMS — TLS - server-side certificate - TLS version too low
 * OCPP 2.0.1 Edition 4 Part 6, printed pages 614-615. Use case A00.
 * Requirements A00.FR.314, .315, .409, .416, .417, .418.
 * Prerequisite: the CSMS supports security profile 2 and/or 3 (this run uses profile 2 over TLS).
 *
 * Steps 1-2: a ClientHello that only offers TLS 1.0, and one that only offers TLS 1.1 (both
 * "lower than 1.2"), built by hand. The CSMS must end the handshake (alert or close) and must
 * not answer with a ServerHello.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { endpointOf, handshake, legacyClientHello } from './tlsProbe.ts'

export default defineCase({
  id: 'TC_A_06_CSMS',
  title: 'TLS - server-side certificate - TLS version too low',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    // The script lists StatusNotificationRequest and NotifyEventRequest (AvailabilityState) for the connector state notifications.
    t.station.notifyEventForStatus = true
    const station = t.csms.station
    const endpoint = endpointOf(station.wsUrl)
    if (!endpoint.tls || !station.caCert) t.blocked('TLS endpoint', `This run targets a plain ws:// endpoint (security profile ${station.securityProfile}); the script needs security profile 2 or 3 (run without --sp 1)`)

    await t.step('1-2', 'Client Hello with a TLS version lower than 1.2; CSMS notices it and terminates the connection', async () => {
      for (const [name, version] of [['TLS 1.0', 0x0301], ['TLS 1.1', 0x0302]] as const) {
        const result = await legacyClientHello(endpoint, version)
        t.note(`${name} ClientHello: ${result.outcome} (${result.detail})`)
        t.assert(result.outcome !== 'server_hello', `The CSMS must terminate the connection when the client offers only ${name} (lower than 1.2)`, {
          expected: 'TLS alert or connection closed',
          received: result.detail,
        })
      }
    })
    await t.step('3-6', 'Client Hello with TLS 1.2 or higher; Server Hello with the configured server certificate; handshake finished', async () => {
      const session = await handshake(endpoint, { ca: station.caCert!, minVersion: 'TLSv1.2' })
      t.assert(session.ok, 'The CSMS must complete a TLS handshake with TLS 1.2 or higher', { expected: 'handshake completed', received: session.error })
      t.note(`Negotiated ${session.protocol} ${session.cipher}`)
    })
    await t.step('7-8', 'HTTP upgrade request with username/password (security profile 2); CSMS upgrades to a secured WebSocket', async () => {
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must upgrade the connection to a (secured) WebSocket connection', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
    await t.step('9-10', 'BootNotificationRequest (PowerUp); BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('11-12', 'Test System notifies the current state of all connectors; CSMS responds accordingly', () => t.station.notifyAllConnectors())
  },
})
