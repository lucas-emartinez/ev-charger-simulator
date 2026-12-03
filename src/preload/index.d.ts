/**
 * Type declarations for the preload context bridge.
 *
 * Import this in renderer code so `window.api` is fully typed.
 */

export interface IpcResult {
  success: boolean
  error?: string
  [key: string]: unknown
}

export interface OcppSimulatorAPI {
  ws: {
    /** Open a WebSocket connection to the CSMS for a given charger instance */
    connect: (
      instanceId: string,
      config: {
        url: string
        chargePointId: string
        username?: string
        password?: string
        subprotocol: 'ocpp1.6' | 'ocpp2.0.1' | 'ocpp2.1'
        isAuthKeyHex?: boolean
        /**
         * OCPP Security Profile (per OCPP 2.0.1 spec, Section A00):
         *   P1 = Unsecured transport + Basic Auth (ws://, trusted/VPN networks)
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
    ) => Promise<IpcResult>

    /** Send a raw OCPP JSON message over the WebSocket */
    send: (instanceId: string, message: string) => Promise<IpcResult>

    /** Disconnect a specific charger instance */
    disconnect: (instanceId: string) => Promise<IpcResult>

    /** Flush queued offline messages for an instance. Returns count of flushed/failed. */
    flushQueue: (instanceId: string) => Promise<IpcResult & { flushed?: number; failed?: number }>

    /** Get the number of queued messages for an instance. */
    queueSize: (instanceId: string) => Promise<IpcResult & { size?: number }>

    /** Subscribe to incoming OCPP messages. Returns an unsubscribe function. */
    onMessage: (callback: (data: unknown) => void) => () => void

    /** Subscribe to connection status changes. Returns an unsubscribe function. */
    onStatus: (callback: (data: unknown) => void) => () => void

    /** Subscribe to connection errors. Returns an unsubscribe function. */
    onError: (callback: (data: unknown) => void) => () => void
  }

  fs: {
    /** Save a JSON config to the app data directory */
    saveConfig: (filename: string, data: string) => Promise<IpcResult>

    /** Load a JSON config by filename */
    loadConfig: (filename: string) => Promise<IpcResult & { data?: string }>

    /** List all saved config filenames */
    listConfigs: () => Promise<IpcResult & { files?: string[] }>

    /** Export a log string to a user-chosen file (shows save dialog) */
    exportLog: (content: string, defaultName?: string) => Promise<IpcResult & { path?: string }>
  }

  /** Persisted renderer stores, kept apart from the user's saved configs */
  state: {
    /** Load a store file; data is null when nothing was saved yet */
    load: (filename: string) => Promise<IpcResult & { data?: string | null }>

    /** Save a store file atomically */
    save: (filename: string, data: string) => Promise<IpcResult>

    /** Delete a store file */
    remove: (filename: string) => Promise<IpcResult>
  }

  certs: {
    /** Open a native file picker for certificate/key files. Returns path + PEM content. */
    pickCertFile: (title?: string) => Promise<IpcResult & { path?: string; content?: string }>

    /** Read a certificate file from an absolute path. Returns PEM content. */
    readCertFile: (filePath: string) => Promise<IpcResult & { content?: string }>
  }
}

declare global {
  interface Window {
    api: OcppSimulatorAPI
  }
}
