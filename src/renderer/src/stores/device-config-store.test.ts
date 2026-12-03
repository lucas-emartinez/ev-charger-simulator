import assert from 'node:assert/strict'
import { test } from 'node:test'

import { DEVICE_CONFIG_FILENAME, useDeviceConfigStore } from './device-config-store'

test('OCPP configuration changed by the CSMS is saved and restored after a restart', async () => {
  const files = new Map<string, string>()
  ;(globalThis as Record<string, unknown>).window = {
    api: {
      state: {
        load: async (name: string) => ({ success: true, data: files.get(name) ?? null }),
        save: async (name: string, data: string) => { files.set(name, data); return { success: true } },
        remove: async (name: string) => { files.delete(name); return { success: true } },
      },
    },
  }
  try {
    const store = useDeviceConfigStore.getState()
    assert.equal(store.setConfigValue('HeartbeatInterval', '120'), true)
    assert.equal(store.setVariable('SecurityCtrlr', 'BasicAuthPassword', 'from-csms'), true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const saved = files.get(DEVICE_CONFIG_FILENAME)
    assert.ok(saved)

    // Simulate a restart: in-memory defaults, then hydrate from the saved file
    useDeviceConfigStore.getState().initDefaults()
    assert.equal(useDeviceConfigStore.getState().getConfigValue('HeartbeatInterval'), '30')
    files.set(DEVICE_CONFIG_FILENAME, saved)
    await useDeviceConfigStore.persist.rehydrate()
    assert.equal(useDeviceConfigStore.getState().getConfigValue('HeartbeatInterval'), '120')
    assert.equal(useDeviceConfigStore.getState().getVariable('SecurityCtrlr', 'BasicAuthPassword')?.value, 'from-csms')
  } finally {
    useDeviceConfigStore.getState().initDefaults()
    delete (globalThis as Record<string, unknown>).window
  }
})
