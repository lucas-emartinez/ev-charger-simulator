import { useEffect, useState } from 'react'
import { useInstanceStore } from '@/stores/instance-store'
import { useDeviceConfigStore } from '@/stores/device-config-store'
import { useConfigPersistence } from '@/hooks/useConfigPersistence'
import { CONNECTOR_LABELS } from '@/lib/constants'
import { clampConnectorPowerKw, electricalRatingKw } from '@/simulation/power-limit'
import { Plus, Trash2, Settings2, Save, Download, Upload, FolderOpen } from 'lucide-react'
import { ConfigPersistence } from './ConfigPersistence'
import { ChargerPresetSelector } from './ChargerPresetSelector'
import type { ChargerPreset } from '@/simulation/charger-presets'
import type { ConnectorType } from '@/types/charger'
import type { OcppVersion } from '@/types/ocpp'

const CONNECTOR_TYPES: ConnectorType[] = [
  'cCCS1', 'cCCS2', 'cChaoJi', 'cTesla', 'cType1', 'cType2', 'cGBT',
  'sType1', 'sType2', 'sType3',
]

export function ChargerConfigPanel({ instanceId }: { instanceId: string }) {
  const config = useInstanceStore((s) => s.instances[instanceId]?.config)
  const [selectedPreset, setSelectedPreset] = useState<string | undefined>(undefined)
  const {
    saveConfig,
    loadConfig,
    refreshConfigList,
    exportConfig,
    savedConfigs,
    saveStatus,
  } = useConfigPersistence(instanceId)

  const forceSetVariable = useDeviceConfigStore((s) => s.forceSetVariable)

  const handlePresetSelect = (preset: ChargerPreset | undefined) => {
    if (!preset) {
      setSelectedPreset(undefined)
      return
    }
    setSelectedPreset(preset.name)
    useInstanceStore.getState().updateConfig(instanceId, {
      vendor: preset.vendor,
      model: preset.model,
      chargerType: preset.chargerType,
      evses: preset.evses,
    })
    // Sync OCPP 2.x device model variables
    forceSetVariable('ChargingStation', 'VendorName', preset.vendor)
    forceSetVariable('ChargingStation', 'Model', preset.model)
    forceSetVariable('ChargingStation', 'Power', String(preset.totalPowerKw))
  }

  useEffect(() => {
    refreshConfigList()
  }, [refreshConfigList])

  const handleApply = () => {
    if (config) {
      useInstanceStore.getState().initEvses(instanceId, config.evses)
    }
  }

  if (!config) return null

  const saveStatusLabel =
    saveStatus === 'saving' ? 'Saving...' :
    saveStatus === 'saved' ? 'Saved' :
    saveStatus === 'error' ? 'Error' :
    'Save Config'

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-text">Charger Configuration</h2>
        <button
          onClick={handleApply}
          className="flex items-center gap-1.5 rounded bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover transition-colors"
        >
          <Settings2 className="h-3.5 w-3.5" />
          Apply & Re-init EVSEs
        </button>
      </div>

      {/* Quick Config Actions */}
      <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-text-muted" />
          <h3 className="text-sm font-medium text-text">Quick Config</h3>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => saveConfig()}
            disabled={saveStatus === 'saving'}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              saveStatus === 'saved'
                ? 'bg-emerald-500/10 text-emerald-400'
                : saveStatus === 'error'
                  ? 'bg-red-500/10 text-red-400'
                  : 'bg-primary text-white hover:bg-primary-hover'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            {saveStatusLabel}
          </button>

          <button
            onClick={exportConfig}
            className="flex items-center gap-1.5 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
        </div>

        {savedConfigs.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <span className="text-[10px] uppercase text-text-muted">Saved Configs</span>
            <div className="flex flex-wrap gap-1.5">
              {savedConfigs.map((file) => (
                <button
                  key={file}
                  onClick={() => loadConfig(file)}
                  className="flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[11px] text-text-muted hover:border-primary hover:text-text transition-colors"
                >
                  <Upload className="h-3 w-3" />
                  {file.replace(/\.json$/, '')}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Model Preset */}
      <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-medium text-text">Charger Model</h3>
          <span className="text-[10px] text-text-muted">Select a real hardware profile</span>
        </div>
        <ChargerPresetSelector
          selectedPreset={selectedPreset}
          onSelect={handlePresetSelect}
        />
      </div>

      {/* Device Info */}
      <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
        <h3 className="text-sm font-medium text-text">Device Information</h3>
        <div className="grid grid-cols-2 gap-3">
          {[
            { key: 'vendor', label: 'Vendor' },
            { key: 'model', label: 'Model' },
            { key: 'serialNumber', label: 'Serial Number' },
            { key: 'firmwareVersion', label: 'Firmware Version' },
          ].map(({ key, label }) => (
            <div key={key} className="space-y-1">
              <label className="text-[10px] uppercase text-text-muted">{label}</label>
              <input
                type="text"
                value={(config as unknown as Record<string, string>)[key] ?? ''}
                onChange={(e) => {
                  useInstanceStore.getState().updateConfig(instanceId, { [key]: e.target.value })
                  if (key === 'vendor' || key === 'model') setSelectedPreset(undefined)
                }}
                className="h-8 w-full rounded border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Timing */}
      <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
        <h3 className="text-sm font-medium text-text">Timing</h3>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[10px] uppercase text-text-muted">Heartbeat Interval (s)</label>
            <input
              type="number"
              min={1}
              max={3600}
              value={config.heartbeatIntervalSec}
              onChange={(e) => useInstanceStore.getState().updateConfig(instanceId, { heartbeatIntervalSec: Number(e.target.value) })}
              className="h-8 w-full rounded border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] uppercase text-text-muted">Metrics Interval (s)</label>
            <input
              type="number"
              min={1}
              max={300}
              value={config.meterValueIntervalSec}
              onChange={(e) => useInstanceStore.getState().updateConfig(instanceId, { meterValueIntervalSec: Number(e.target.value) })}
              className="h-8 w-full rounded border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* EVSE Configuration */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-text">EVSEs ({config.evses.length})</h3>
          <button
            onClick={() => useInstanceStore.getState().addEvse(instanceId)}
            disabled={config.evses.length >= 8}
            className="flex items-center gap-1 rounded bg-surface-hover px-3 py-1.5 text-xs text-text-muted hover:bg-surface-active hover:text-text disabled:opacity-30 transition-colors"
          >
            <Plus className="h-3 w-3" />
            Add EVSE
          </button>
        </div>

        {config.evses.map((evse) => (
          <div key={evse.id} className="rounded-lg border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-text">EVSE {evse.id}</span>
              <button
                onClick={() => useInstanceStore.getState().removeEvse(instanceId, evse.id)}
                disabled={config.evses.length <= 1}
                className="text-text-dim hover:text-error disabled:opacity-30 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {evse.connectors.map((conn) => (
              <div key={conn.id} className="grid grid-cols-4 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] uppercase text-text-muted">Type</label>
                  <select
                    value={conn.type}
                    onChange={(e) =>
                      useInstanceStore.getState().updateConnector(instanceId, evse.id, conn.id, { type: e.target.value as ConnectorType })
                    }
                    className="h-8 w-full rounded border border-border bg-background px-2 text-xs text-text focus:border-primary focus:outline-none"
                  >
                    {CONNECTOR_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {CONNECTOR_LABELS[ct]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase text-text-muted">Max kW</label>
                  <input
                    type="number"
                    min={0}
                    max={electricalRatingKw(conn) ?? undefined}
                    step="any"
                    value={conn.maxPowerKw}
                    title={`Rated for at most ${electricalRatingKw(conn) ?? '?'} kW at ${conn.maxVoltage} V / ${conn.maxAmperage} A`}
                    onChange={(e) =>
                      useInstanceStore.getState().updateConnector(instanceId, evse.id, conn.id, {
                        maxPowerKw: clampConnectorPowerKw(conn, Number(e.target.value)),
                      })
                    }
                    className="h-8 w-full rounded border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase text-text-muted">Max V</label>
                  <input
                    type="number"
                    min={100}
                    max={1000}
                    value={conn.maxVoltage}
                    onChange={(e) =>
                      useInstanceStore.getState().updateConnector(instanceId, evse.id, conn.id, { maxVoltage: Number(e.target.value) })
                    }
                    className="h-8 w-full rounded border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase text-text-muted">Phase</label>
                  <select
                    value={conn.phaseConfig?.count === 3 ? 'three' : 'single'}
                    onChange={(e) =>
                      useInstanceStore.getState().updateConnector(instanceId, evse.id, conn.id, { phaseConfig: { count: e.target.value === 'three' ? 3 : 1 } })
                    }
                    className="h-8 w-full rounded border border-border bg-background px-2 text-xs text-text focus:border-primary focus:outline-none"
                  >
                    <option value="single">Single</option>
                    <option value="three">Three</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Persistence */}
      <ConfigPersistence instanceId={instanceId} />
    </div>
  )
}
