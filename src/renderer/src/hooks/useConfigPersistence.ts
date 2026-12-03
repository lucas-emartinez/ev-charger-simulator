import { useState, useCallback } from 'react'
import { useInstanceStore } from '@/stores/instance-store'
import { configForFile, configFromFile } from '@/lib/config-export'

export function useConfigPersistence(instanceId: string) {
  const config = useInstanceStore((s) => s.instances[instanceId]?.config)
  const [savedConfigs, setSavedConfigs] = useState<string[]>([])
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const saveConfig = useCallback(async (name?: string) => {
    const api = window.api
    if (!api || !config) return

    setSaveStatus('saving')
    const filename = (name ?? config.chargePointId) + '.json'
    const result = await api.fs.saveConfig(filename, JSON.stringify(configForFile(config), null, 2))
    setSaveStatus(result.success ? 'saved' : 'error')
    setTimeout(() => setSaveStatus('idle'), 2000)
  }, [config])

  const loadConfig = useCallback(async (filename: string) => {
    const api = window.api
    if (!api) return

    const result = await api.fs.loadConfig(filename)
    if (result.success && result.data) {
      try {
        const parsed = JSON.parse(result.data)
        useInstanceStore.getState().updateConfig(instanceId, configFromFile(parsed))
      } catch { /* invalid json */ }
    }
  }, [instanceId])

  const refreshConfigList = useCallback(async () => {
    const api = window.api
    if (!api) return

    const result = await api.fs.listConfigs()
    if (result.success && result.files) {
      setSavedConfigs(result.files)
    }
  }, [])

  const exportConfig = useCallback(async () => {
    const api = window.api
    if (!api || !config) return

    await api.fs.exportLog(
      JSON.stringify(configForFile(config), null, 2),
      `${config.chargePointId}-config.json`
    )
  }, [config])

  return {
    saveConfig,
    loadConfig,
    refreshConfigList,
    exportConfig,
    savedConfigs,
    saveStatus,
  }
}
