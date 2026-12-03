/**
 * OcppClient - Single WebSocket connection to a CSMS
 *
 * Manages one WebSocket lifecycle: connect, send, disconnect.
 * Forwards events (message, status, error) to the provided callback
 * so the ConnectionManager can relay them to the renderer process.
 *
 * Implements automatic reconnection with exponential backoff per
 * OCPP 2.0.1 spec Section 5.4 "Reconnecting":
 *   - RetryBackOffWaitMinimum: initial backoff (default: 3s)
 *   - RetryBackOffRandomRange: max random jitter added each attempt (default: 5s)
 *   - RetryBackOffRepeatTimes: times to double before plateauing (default: 5)
 *   - After successful reconnect, backoff resets to minimum.
 */

import WebSocket from 'ws'
import { encodeBasicAuth } from './auth.ts'

export type OcppSubprotocol = 'ocpp1.6' | 'ocpp2.0.1' | 'ocpp2.1'

export interface OcppConnectionConfig {
  url: string
  chargePointId: string
  username?: string
  password?: string
  subprotocol: OcppSubprotocol
  isAuthKeyHex?: boolean
  /**
   * OCPP Security Profile (per OCPP 2.0.1 spec, Section A00):
   *   P1 = Unsecured transport + Basic Auth (ws://, for trusted/VPN networks)
   *   P2 = TLS + Basic Auth (wss://, production standard)
   *   P3 = TLS + Client Certificates (wss://, mutual TLS, NO Basic Auth)
   */
  securityProfile: 1 | 2 | 3
  /** CA certificate PEM string (P2/P3 TLS server verification) */
  tlsCaCert?: string
  /** Client certificate PEM string (P3 mutual TLS only) */
  tlsClientCert?: string
  /** Client private key PEM string (P3 mutual TLS only) */
  tlsClientKey?: string
}

/** OCPP 2.0.1 §8.1-8.3 reconnection backoff parameters */
export interface ReconnectConfig {
  /** Minimum initial backoff in seconds (spec: RetryBackOffWaitMinimum) */
  retryBackOffWaitMinimum: number
  /** Max random jitter in seconds added per attempt (spec: RetryBackOffRandomRange) */
  retryBackOffRandomRange: number
  /** Times to double before plateauing (spec: RetryBackOffRepeatTimes) */
  retryBackOffRepeatTimes: number
  /** Enable auto-reconnect (simulator UI toggle) */
  enabled: boolean
}

const DEFAULT_RECONNECT: ReconnectConfig = {
  retryBackOffWaitMinimum: 3,
  retryBackOffRandomRange: 5,
  retryBackOffRepeatTimes: 5,
  enabled: true,
}

export type OcppEventType = 'message' | 'status' | 'error'

export interface OcppEvent {
  type: OcppEventType
  instanceId: string
  data: unknown
}

export type OcppEventCallback = (event: OcppEvent) => void

export class OcppClient {
  private ws: WebSocket | null = null
  private cancelHandshake: (() => void) | null = null
  private instanceId: string
  private callback: OcppEventCallback

  // --- Reconnection state (OCPP 2.0.1 §5.4) ---
  private lastConfig: OcppConnectionConfig | null = null
  private reconnectConfig: ReconnectConfig = { ...DEFAULT_RECONNECT }
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempt = 0
  /** true when disconnect() was called explicitly (user-initiated) */
  private intentionalDisconnect = false

  constructor(instanceId: string, callback: OcppEventCallback) {
    this.instanceId = instanceId
    this.callback = callback
  }

  get connected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN
  }

  get reconnecting(): boolean {
    return this.reconnectTimer !== null
  }

  /** Update reconnect parameters (called from renderer when config changes) */
  setReconnectConfig(config: Partial<ReconnectConfig>): void {
    Object.assign(this.reconnectConfig, config)
  }

  async connect(config: OcppConnectionConfig): Promise<{ success: boolean; error?: string }> {
    // Store config for reconnection attempts
    this.lastConfig = config
    this.intentionalDisconnect = false
    this.cancelReconnect()

    return this.doConnect(config)
  }

  private async doConnect(config: OcppConnectionConfig): Promise<{ success: boolean; error?: string }> {
    this.closeSocket()

    const profile = config.securityProfile

    let url: URL
    try {
      url = new URL(config.url)
    } catch {
      return { success: false, error: 'Invalid CSMS WebSocket URL' }
    }
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
      return { success: false, error: 'CSMS URL must use ws:// or wss://' }
    }
    // ws would turn user:password@ into a Basic Authorization header the UI never shows, and the
    // URL ends up in logs. Credentials go in the Basic Auth fields only.
    if (url.username || url.password) {
      return { success: false, error: 'Remove the user and password from the CSMS URL; enter them in the Basic Auth fields' }
    }
    if (profile >= 2) url.protocol = 'wss:'
    url.pathname = url.pathname.replace(/\/$/, '') + '/' + encodeURIComponent(config.chargePointId)

    // --- Headers ---
    // P1/P2: Basic Auth (username + AuthorizationKey)
    // P3: NO Basic Auth (uses client certificates instead)
    const headers: Record<string, string> = {}
    if (profile <= 2 && config.username && config.password) {
      headers['Authorization'] = encodeBasicAuth(
        config.username,
        config.password,
        config.isAuthKeyHex ?? false
      )
    }

    // --- TLS options based on security profile ---
    const wsOptions: WebSocket.ClientOptions = {
      headers,
      rejectUnauthorized: true,
    }

    // P2/P3: optionally pin the CA certificate for TLS server verification
    if (profile >= 2 && config.tlsCaCert) {
      wsOptions.ca = config.tlsCaCert
    }

    // P3 only: client certificate for mutual TLS (mTLS)
    if (profile === 3) {
      if (config.tlsClientCert) wsOptions.cert = config.tlsClientCert
      if (config.tlsClientKey) wsOptions.key = config.tlsClientKey
      if (!config.tlsClientCert || !config.tlsClientKey) {
        return { success: false, error: 'Security Profile 3 requires client certificate and private key for mutual TLS' }
      }
    }

    return new Promise((resolve) => {
      try {
        const socket = new WebSocket(url, [config.subprotocol], wsOptions)
        this.ws = socket
        this.cancelHandshake = () => resolve({ success: false, error: 'Connection cancelled' })

        socket.on('open', () => {
          if (this.ws !== socket) return
          this.cancelHandshake = null
          // Successful connection — reset backoff (OCPP 2.0.1 §5.4)
          const reconnected = this.reconnectAttempt > 0
          this.reconnectAttempt = 0
          this.emit('status', {
            connected: true,
            instanceId: this.instanceId,
            reconnected,
          })
          resolve({ success: true })
        })

        socket.on('message', (data: WebSocket.Data) => {
          if (this.ws !== socket) return
          this.emit('message', { instanceId: this.instanceId, raw: data.toString() })
        })

        socket.on('close', (code: number, reason: Buffer) => {
          resolve({ success: false, error: 'Connection closed' })
          if (this.ws !== socket) return
          this.ws = null
          this.cancelHandshake = null

          this.emit('status', {
            connected: false,
            instanceId: this.instanceId,
            code,
            reason: reason.toString(),
          })

          // Auto-reconnect only if not intentionally disconnected
          if (!this.intentionalDisconnect && this.reconnectConfig.enabled && this.lastConfig) {
            this.scheduleReconnect()
          }
        })

        socket.on('error', (error: Error) => {
          if (this.ws === socket) this.emit('error', { instanceId: this.instanceId, error: error.message })
          // If we haven't resolved yet (error during handshake), resolve with failure
          resolve({ success: false, error: error.message })
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        resolve({ success: false, error: message })
      }
    })
  }

  /**
   * Schedule a reconnection attempt using exponential backoff with jitter.
   *
   * OCPP 2.0.1 §5.4:
   *   backoff = min(RetryBackOffWaitMinimum * 2^attempt, maxBackoff) + random(0, RetryBackOffRandomRange)
   *   After RetryBackOffRepeatTimes doublings, stop increasing.
   */
  private scheduleReconnect(): void {
    const { retryBackOffWaitMinimum, retryBackOffRandomRange, retryBackOffRepeatTimes } = this.reconnectConfig

    // Calculate backoff: double for each attempt, up to retryBackOffRepeatTimes
    const doublings = Math.min(this.reconnectAttempt, retryBackOffRepeatTimes)
    const baseBackoff = retryBackOffWaitMinimum * Math.pow(2, doublings)
    const jitter = Math.random() * retryBackOffRandomRange
    const backoffMs = (baseBackoff + jitter) * 1000

    this.reconnectAttempt++

    this.emit('status', {
      connected: false,
      instanceId: this.instanceId,
      reconnecting: true,
      attempt: this.reconnectAttempt,
      nextRetryMs: Math.round(backoffMs),
    })

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.intentionalDisconnect || !this.lastConfig) return

      void this.doConnect(this.lastConfig)
    }, backoffMs)
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.reconnectAttempt = 0
  }

  send(message: string): { success: boolean; error?: string } {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return { success: false, error: 'Not connected' }
    }
    this.ws.send(message)
    return { success: true }
  }

  disconnect(): void {
    this.intentionalDisconnect = true
    this.cancelReconnect()

    this.closeSocket()
    this.emit('status', { connected: false, instanceId: this.instanceId })
  }

  private closeSocket(): void {
    const socket = this.ws
    this.ws = null
    this.cancelHandshake?.()
    this.cancelHandshake = null
    socket?.close()
  }

  private emit(type: OcppEventType, data: unknown): void {
    this.callback({ type, instanceId: this.instanceId, data })
  }
}
