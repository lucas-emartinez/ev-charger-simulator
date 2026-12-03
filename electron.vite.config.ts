import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        external: ['ws']
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: {
        '@': resolve('src/renderer/src')
      }
    },
    plugins: [react()],
    server: {
      watch: {
        // The conformance harness writes reports here while it runs; without this every new
        // report file reloads the simulator window and drops the charger's connection.
        ignored: ['**/harness/**', '**/docs/**', '**/tests/**', '**/out/**']
      }
    }
  }
})
