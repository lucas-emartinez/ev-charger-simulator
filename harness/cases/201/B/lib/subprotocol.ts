/**
 * Helper for TC_B_58_CSMS: opens a raw WebSocket upgrade offering an arbitrary list of
 * Sec-WebSocket-Protocol values (the engine's station client only offers one). It records what
 * the CSMS answered to the HTTP upgrade request and never sends OCPP frames.
 */
import WebSocket from 'ws'
import type { Station } from '../../../../src/station/station.ts'

export interface UpgradeOutcome {
  /** True when the CSMS answered HTTP 101 Switching Protocols. */
  upgraded: boolean
  httpStatus?: number
  /** The Sec-WebSocket-Protocol header of the HTTP response, if any. */
  selectedProtocol?: string
  error?: string
}

export async function upgradeWithProtocols(station: Station, protocols: string[], timeoutMs = 10_000): Promise<UpgradeOutcome> {
  const { wsUrl, password, caCert, securityProfile } = station.connection
  const url = new URL(wsUrl)
  if (securityProfile >= 2) url.protocol = 'wss:'
  url.pathname = url.pathname.replace(/\/$/, '') + '/' + encodeURIComponent(station.id)
  const headers: Record<string, string> = {}
  if (password) headers.Authorization = 'Basic ' + Buffer.from(`${station.id}:${password}`).toString('base64')
  const offered = protocols.join(', ')
  station.log.add({ station: station.id, direction: 'CS->CSMS', kind: 'CONNECT', note: `HTTP upgrade ${url.toString()} Sec-WebSocket-Protocol: ${offered}` })

  return new Promise<UpgradeOutcome>((resolve) => {
    let outcome: UpgradeOutcome | undefined
    const done = (value: UpgradeOutcome) => {
      if (outcome) return
      outcome = value
      station.log.add({
        station: station.id,
        direction: 'CSMS->CS',
        kind: value.upgraded ? 'CONNECT' : 'CLOSE',
        note: value.upgraded
          ? `HTTP 101 Switching Protocols, Sec-WebSocket-Protocol: ${value.selectedProtocol ?? '(absent)'}`
          : `upgrade refused: ${value.httpStatus ? `HTTP ${value.httpStatus}` : (value.error ?? 'unknown')}`,
      })
      try {
        socket.terminate()
      } catch {
        /* already closed */
      }
      resolve(value)
    }
    // ws only validates the offered tokens; it accepts any list of valid tokens.
    const socket = new WebSocket(url, protocols, { headers, ca: caCert, rejectUnauthorized: true, handshakeTimeout: timeoutMs })
    // 'upgrade' fires for every HTTP 101, before ws checks the chosen subprotocol itself.
    socket.on('upgrade', (response) => {
      const header = response.headers['sec-websocket-protocol']
      done({ upgraded: true, httpStatus: response.statusCode, selectedProtocol: Array.isArray(header) ? header.join(', ') : header })
    })
    socket.on('unexpected-response', (_request, response) => done({ upgraded: false, httpStatus: response.statusCode }))
    socket.on('error', (error) => done({ upgraded: false, error: error.message }))
    socket.on('close', () => done({ upgraded: false, error: 'closed before upgrade' }))
    setTimeout(() => done({ upgraded: false, error: `no answer to the upgrade within ${timeoutMs} ms` }), timeoutMs + 1000)
  })
}
