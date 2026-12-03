/**
 * Certificate IPC Handlers
 *
 * Provides certificate file operations for OCPP security profiles 1-3.
 *
 * Handlers:
 *   pick-cert-file  - Open a file dialog and return the PEM content + path
 *   read-cert-file  - Read a certificate file from a known absolute path
 */

import { ipcMain, dialog, BrowserWindow } from 'electron'
import { promises as fs } from 'fs'

export function registerCertificateHandlers(window: BrowserWindow): void {
  /**
   * Open native file picker for certificate/key files.
   * Returns { success, path, content } with the PEM string.
   */
  ipcMain.handle('pick-cert-file', async (_event, title?: string) => {
    try {
      const result = await dialog.showOpenDialog(window, {
        title: title ?? 'Select Certificate File',
        properties: ['openFile'],
        filters: [
          { name: 'Certificates', extensions: ['pem', 'crt', 'cer', 'key', 'der'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      })

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: 'Selection cancelled' }
      }

      const filePath = result.filePaths[0]
      const content = await fs.readFile(filePath, 'utf-8')
      return { success: true, path: filePath, content }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })

  /**
   * Read a certificate file from an absolute path (used to reload certs on reconnect).
   */
  ipcMain.handle('read-cert-file', async (_event, filePath: string) => {
    try {
      const content = await fs.readFile(filePath, 'utf-8')
      return { success: true, content }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })
}
