/**
 * Preload Script - Context Bridge
 *
 * Exposes a typed `window.api` object to the renderer process.
 * All communication with the main process goes through these channels.
 */

import { contextBridge, ipcRenderer } from 'electron'
import type { OcppConnectionConfig } from '../main/websocket/ocpp-client'

export interface IpcResult {
  success: boolean
  error?: string
  [key: string]: unknown
}

const api = {
  ws: {
    connect: (instanceId: string, config: OcppConnectionConfig): Promise<IpcResult> =>
      ipcRenderer.invoke('ws-connect', instanceId, config),

    send: (instanceId: string, message: string): Promise<IpcResult> =>
      ipcRenderer.invoke('ws-send', instanceId, message),

    disconnect: (instanceId: string): Promise<IpcResult> =>
      ipcRenderer.invoke('ws-disconnect', instanceId),

    flushQueue: (instanceId: string): Promise<IpcResult & { flushed?: number; failed?: number }> =>
      ipcRenderer.invoke('ws-flush-queue', instanceId),

    queueSize: (instanceId: string): Promise<IpcResult & { size?: number }> =>
      ipcRenderer.invoke('ws-queue-size', instanceId),

    // Event listeners -- renderer subscribes to these channels.
    // Each call removes ALL previous listeners for the channel first,
    // guaranteeing exactly ONE listener per channel regardless of
    // React StrictMode double-mounting or Vite HMR module re-evaluation.
    onMessage: (callback: (data: unknown) => void): (() => void) => {
      ipcRenderer.removeAllListeners('ws-message')
      const listener = (_event: Electron.IpcRendererEvent, data: unknown): void => {
        callback(data)
      }
      ipcRenderer.on('ws-message', listener)
      return () => ipcRenderer.removeListener('ws-message', listener)
    },

    onStatus: (callback: (data: unknown) => void): (() => void) => {
      ipcRenderer.removeAllListeners('ws-status')
      const listener = (_event: Electron.IpcRendererEvent, data: unknown): void => {
        callback(data)
      }
      ipcRenderer.on('ws-status', listener)
      return () => ipcRenderer.removeListener('ws-status', listener)
    },

    onError: (callback: (data: unknown) => void): (() => void) => {
      ipcRenderer.removeAllListeners('ws-error')
      const listener = (_event: Electron.IpcRendererEvent, data: unknown): void => {
        callback(data)
      }
      ipcRenderer.on('ws-error', listener)
      return () => ipcRenderer.removeListener('ws-error', listener)
    }
  },

  fs: {
    saveConfig: (filename: string, data: string): Promise<IpcResult> =>
      ipcRenderer.invoke('save-config', filename, data),

    loadConfig: (filename: string): Promise<IpcResult & { data?: string }> =>
      ipcRenderer.invoke('load-config', filename),

    listConfigs: (): Promise<IpcResult & { files?: string[] }> =>
      ipcRenderer.invoke('list-configs'),

    exportLog: (content: string, defaultName?: string): Promise<IpcResult & { path?: string }> =>
      ipcRenderer.invoke('export-log', content, defaultName)
  },

  state: {
    /** Load a persisted store file; data is null when nothing was saved yet. */
    load: (filename: string): Promise<IpcResult & { data?: string | null }> =>
      ipcRenderer.invoke('state-load', filename),

    save: (filename: string, data: string): Promise<IpcResult> =>
      ipcRenderer.invoke('state-save', filename, data),

    remove: (filename: string): Promise<IpcResult> =>
      ipcRenderer.invoke('state-remove', filename),
  },

  certs: {
    /** Open a native file picker for certificate/key files. Returns path + PEM content. */
    pickCertFile: (title?: string): Promise<IpcResult & { path?: string; content?: string }> =>
      ipcRenderer.invoke('pick-cert-file', title),

    /** Read a certificate file from an absolute path. Returns PEM content. */
    readCertFile: (filePath: string): Promise<IpcResult & { content?: string }> =>
      ipcRenderer.invoke('read-cert-file', filePath),
  }
}

// Expose on window.api
contextBridge.exposeInMainWorld('api', api)

// Export the type for the .d.ts declaration file
export type OcppSimulatorAPI = typeof api
