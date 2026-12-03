/**
 * File System IPC Handlers
 *
 * Provides persistent config storage and log export for the simulator.
 *
 * Handlers:
 *   save-config  - Write a JSON config to the app data directory
 *   load-config  - Read a JSON config by filename
 *   list-configs - List all saved config files
 *   export-log   - Save a log string to a user-chosen path via save dialog
 *   state-load / state-save / state-remove - persisted renderer stores,
 *                  kept apart from the user's saved configs (see state-store)
 */

import { ipcMain, dialog, app, BrowserWindow, safeStorage } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import { StateStore, isStateFile, writeFileAtomic } from '../state-store'

/**
 * Resolve the configs directory inside Electron's userData path.
 * Creates it on first access.
 */
async function getConfigDir(): Promise<string> {
  const dir = path.join(app.getPath('userData'), 'configs')
  await fs.mkdir(dir, { recursive: true })
  return dir
}

function getStateStore(): StateStore {
  const userData = app.getPath('userData')
  return new StateStore(path.join(userData, 'state'), path.join(userData, 'configs'), {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (encrypted) => safeStorage.decryptString(encrypted),
  })
}

export function registerFileSystemHandlers(window: BrowserWindow): void {
  ipcMain.handle('save-config', async (_event, filename: string, data: string) => {
    try {
      const dir = await getConfigDir()
      const safeName = path.basename(filename) // prevent directory traversal
      if (isStateFile(safeName)) {
        return { success: false, error: `"${safeName}" is reserved for the app state` }
      }
      const filePath = path.join(dir, safeName)
      await writeFileAtomic(filePath, data)
      return { success: true, path: filePath }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })

  ipcMain.handle('load-config', async (_event, filename: string) => {
    try {
      const dir = await getConfigDir()
      const safeName = path.basename(filename)
      const filePath = path.join(dir, safeName)
      const data = await fs.readFile(filePath, 'utf-8')
      return { success: true, data }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })

  ipcMain.handle('list-configs', async () => {
    try {
      const dir = await getConfigDir()
      const files = await fs.readdir(dir)
      const jsonFiles = files.filter((f) => f.endsWith('.json') && !isStateFile(f))
      return { success: true, files: jsonFiles }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })

  ipcMain.handle('state-load', async (_event, filename: string) => {
    try {
      const data = await getStateStore().load(filename)
      return { success: true, data }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })

  ipcMain.handle('state-save', async (_event, filename: string, data: string) => {
    try {
      await getStateStore().save(filename, data)
      return { success: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })

  ipcMain.handle('state-remove', async (_event, filename: string) => {
    try {
      await getStateStore().remove(filename)
      return { success: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })

  ipcMain.handle('export-log', async (_event, content: string, defaultName?: string) => {
    try {
      const result = await dialog.showSaveDialog(window, {
        title: 'Export Log',
        defaultPath: defaultName ?? 'ocpp-simulator.log',
        filters: [
          { name: 'Log Files', extensions: ['log', 'txt'] },
          { name: 'JSON', extensions: ['json'] },
          { name: 'All Files', extensions: ['*'] }
        ]
      })

      if (result.canceled || !result.filePath) {
        return { success: false, error: 'Export cancelled' }
      }

      await fs.writeFile(result.filePath, content, 'utf-8')
      return { success: true, path: result.filePath }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: message }
    }
  })
}
