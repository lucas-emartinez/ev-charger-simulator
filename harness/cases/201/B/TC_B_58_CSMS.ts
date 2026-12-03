/**
 * TC_B_58_CSMS — WebSocket Subprotocol negotiation
 * OCPP 2.0.1 Edition 4 Part 6, printed page 656. Part 4 (JSON over WebSockets), section 3.1.2.
 * The engine's station client offers one subprotocol only, so the two upgrade requests are made with
 * cases/201/B/lib/subprotocol.ts (same credentials and CA as the station).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { upgradeWithProtocols } from './lib/subprotocol.ts'

export default defineCase({
  id: 'TC_B_58_CSMS',
  title: 'WebSocket Subprotocol negotiation',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    await t.step('1-2', 'HTTP upgrade with Sec-WebSocket-Protocol: ocpp0.1; the CSMS rejects it and does NOT upgrade', async () => {
      const outcome = await upgradeWithProtocols(t.station, ['ocpp0.1'])
      t.assert(!outcome.upgraded, 'The CSMS must not upgrade a connection that only offers the unsupported subprotocol ocpp0.1', {
        expected: 'upgrade refused (no HTTP 101)',
        received: `HTTP ${outcome.httpStatus}, Sec-WebSocket-Protocol: ${outcome.selectedProtocol ?? '(absent)'}`,
      })
    })
    await t.step('3-4', 'HTTP upgrade with Sec-WebSocket-Protocol: ocpp0.1, ocpp2.0.1; the CSMS upgrades', async () => {
      const selected = t.station.adapter.subprotocol
      const outcome = await upgradeWithProtocols(t.station, ['ocpp0.1', selected])
      t.assert(outcome.upgraded, 'The CSMS must accept the connection and upgrade it to a WebSocket', {
        expected: 'HTTP 101 Switching Protocols',
        received: outcome.httpStatus ? `HTTP ${outcome.httpStatus}` : outcome.error,
      })
      t.equal(outcome.selectedProtocol, selected, 'Sec-WebSocket-Protocol header of the HTTP upgrade response')
    })
  },
})
