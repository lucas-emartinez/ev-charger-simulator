import { useState, useCallback } from 'react'
import { useInstanceStore } from '@/stores/instance-store'
import { configForFile, configFromFile } from '@/lib/config-export'
import {
  Save,
  FolderOpen,
  Clipboard,
  RotateCcw,
  Check,
  AlertCircle,
  FileJson,
} from 'lucide-react'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CONFIG_FILENAME = 'charger-config.json'

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ConfigPersistence({ instanceId }: { instanceId: string }) {
  const config = useInstanceStore((s) => s.instances[instanceId]?.config)

  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [savedPath, setSavedPath] = useState<string | null>(null)
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const showStatus = useCallback((type: 'success' | 'error', message: string) => {
    setStatus({ type, message })
    setTimeout(() => setStatus(null), 3000)
  }, [])

  // -- Save to disk ---------------------------------------------------------

  const handleSave = useCallback(async () => {
    if (!config) return
    try {
      const json = JSON.stringify(configForFile(config), null, 2)
      const result = await window.api.fs.saveConfig(CONFIG_FILENAME, json)
      if (result.success) {
        setLastSaved(new Date())
        setSavedPath(CONFIG_FILENAME)
        showStatus('success', 'Configuration saved')
      } else {
        showStatus('error', result.error ?? 'Failed to save configuration')
      }
    } catch (err) {
      showStatus('error', err instanceof Error ? err.message : 'Unexpected error saving')
    }
  }, [config, showStatus])

  // -- Load from disk -------------------------------------------------------

  const handleLoad = useCallback(async () => {
    try {
      const result = await window.api.fs.loadConfig(CONFIG_FILENAME)
      if (result.success && result.data) {
        const parsed = JSON.parse(result.data)
        useInstanceStore.getState().updateConfig(instanceId, configFromFile(parsed))
        showStatus('success', 'Configuration loaded')
      } else {
        showStatus('error', result.error ?? 'No saved configuration found')
      }
    } catch (err) {
      showStatus('error', err instanceof Error ? err.message : 'Failed to parse configuration')
    }
  }, [instanceId, showStatus])

  // -- Copy to clipboard ----------------------------------------------------

  const handleExport = useCallback(async () => {
    if (!config) return
    try {
      const json = JSON.stringify(configForFile(config), null, 2)
      await navigator.clipboard.writeText(json)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
      showStatus('success', 'Copied to clipboard')
    } catch {
      showStatus('error', 'Failed to copy to clipboard')
    }
  }, [config, showStatus])

  // -- Reset ----------------------------------------------------------------

  const handleReset = useCallback(() => {
    useInstanceStore.getState().resetConfig(instanceId)
    showStatus('success', 'Configuration reset to defaults')
  }, [instanceId, showStatus])

  return (
    <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
      <div className="flex items-center gap-2">
        <FileJson className="h-4 w-4 text-text-muted" />
        <h3 className="text-sm font-medium text-text">Configuration Persistence</h3>
      </div>

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={handleSave}
          className="flex items-center justify-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-hover transition-colors"
        >
          <Save className="h-3.5 w-3.5" />
          Save Configuration
        </button>

        <button
          onClick={handleLoad}
          className="flex items-center justify-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text transition-colors"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          Load Configuration
        </button>

        <button
          onClick={handleExport}
          className="flex items-center justify-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text transition-colors"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Clipboard className="h-3.5 w-3.5" />}
          {copied ? 'Copied!' : 'Export as JSON'}
        </button>

        <button
          onClick={handleReset}
          className="flex items-center justify-center gap-1.5 rounded bg-red-500/10 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/20 transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset to Defaults
        </button>
      </div>

      {/* Status toast */}
      {status && (
        <div
          className={`flex items-center gap-2 rounded px-3 py-2 text-xs ${
            status.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-400'
              : 'bg-red-500/10 text-red-400'
          }`}
        >
          {status.type === 'success' ? (
            <Check className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          {status.message}
        </div>
      )}

      {/* Metadata */}
      {(lastSaved || savedPath) && (
        <div className="space-y-1 border-t border-border pt-3">
          {lastSaved && (
            <div className="flex items-center justify-between text-[10px]">
              <span className="uppercase text-text-muted">Last Saved</span>
              <span className="text-text-muted tabular-nums">
                {lastSaved.toLocaleTimeString()} &mdash; {lastSaved.toLocaleDateString()}
              </span>
            </div>
          )}
          {savedPath && (
            <div className="flex items-center justify-between text-[10px]">
              <span className="uppercase text-text-muted">File</span>
              <span className="font-mono text-text-muted">{savedPath}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
