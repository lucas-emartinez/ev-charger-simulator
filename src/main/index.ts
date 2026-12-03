/**
 * Electron Main Process - EV Charger Simulator
 *
 * Creates the BrowserWindow, registers all IPC handlers,
 * and manages the application lifecycle.
 */

import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { registerWebSocketHandlers, disconnectAllClients } from './ipc/websocket'
import { registerFileSystemHandlers } from './ipc/file-system'
import { registerCertificateHandlers } from './ipc/certificates'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#0a0a0f',
    title: 'EV Charger Simulator',
    show: false, // Show after ready-to-show to avoid flash
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false // Required for preload to use Node APIs via @electron-toolkit/preload
    }
  })

  // Show window once the renderer is ready (avoids white flash)
  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
    // Auto-open DevTools in development
    if (!app.isPackaged) {
      mainWindow?.webContents.openDevTools({ mode: 'detach' })
    }
  })

  // Open external links in the default browser instead of new Electron windows
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // Register all IPC handlers
  registerWebSocketHandlers(mainWindow)
  registerFileSystemHandlers(mainWindow)
  registerCertificateHandlers(mainWindow)

  // Load the renderer: dev server in development, built file in production
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()

  // macOS: re-create window when dock icon is clicked and no windows exist
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  disconnectAllClients()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
