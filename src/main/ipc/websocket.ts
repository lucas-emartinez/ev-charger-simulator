/**
 * WebSocket IPC Handlers
 *
 * Registers ipcMain.handle calls for:
 *   ws-connect   - Open a WebSocket to CSMS
 *   ws-send      - Send a raw OCPP message
 *   ws-disconnect - Close a specific instance connection
 *
 * All OcppClient events are forwarded to the renderer via
 * BrowserWindow.webContents.send on these channels:
 *   ws-message  - Incoming OCPP message
 *   ws-status   - Connection state changes
 *   ws-error    - Connection errors
 */

import { ipcMain, BrowserWindow } from 'electron'
import { ConnectionManager } from '../websocket/connection-manager'
import { OcppConnectionConfig, OcppEvent } from '../websocket/ocpp-client'

let manager: ConnectionManager | null = null

/**
 * Get or create the singleton ConnectionManager.
 * Lazily initialised so we have a reference to the main window for forwarding events.
 */
function getManager(window: BrowserWindow): ConnectionManager {
  if (!manager) {
    manager = new ConnectionManager((event: OcppEvent) => {
      // Guard: window may have been closed while a socket event fires
      if (window.isDestroyed()) return

      switch (event.type) {
        case 'message':
          window.webContents.send('ws-message', event.data)
          break
        case 'status':
          window.webContents.send('ws-status', event.data)
          break
        case 'error':
          window.webContents.send('ws-error', event.data)
          break
      }
    })
  }
  return manager
}

export function registerWebSocketHandlers(window: BrowserWindow): void {
  ipcMain.handle(
    'ws-connect',
    async (_event, instanceId: string, config: OcppConnectionConfig) => {
      const mgr = getManager(window)
      return mgr.connect(instanceId, config)
    }
  )

  ipcMain.handle('ws-send', async (_event, instanceId: string, message: string) => {
    const mgr = getManager(window)
    return mgr.send(instanceId, message)
  })

  ipcMain.handle('ws-disconnect', async (_event, instanceId: string) => {
    const mgr = getManager(window)
    mgr.disconnect(instanceId)
    return { success: true }
  })

  ipcMain.handle('ws-flush-queue', async (_event, instanceId: string) => {
    const mgr = getManager(window)
    return mgr.flushQueue(instanceId)
  })

  ipcMain.handle('ws-queue-size', async (_event, instanceId: string) => {
    const mgr = getManager(window)
    return { success: true, size: mgr.queueSize(instanceId) }
  })
}

/**
 * Tear down all connections. Called on app quit.
 */
export function disconnectAllClients(): void {
  if (manager) {
    manager.disconnectAll()
    manager = null
  }
}
