// ---------------------------------------------------------------------------
// Persisted state helpers
// ---------------------------------------------------------------------------
// Storage adapter for the Zustand stores that survive restarts, plus the
// merge rules that turn what was saved by any earlier build into a complete,
// current state instead of dropping it.
// ---------------------------------------------------------------------------

import type { PersistStorage, StorageValue } from 'zustand/middleware'
import type { ChargerConfig, ConnectorConfig, EvseConfig } from '../types/charger'
import type { ConfigKey, DeviceVariable } from './device-config-store'
import { clampConnectorPowerKw } from '../simulation/power-limit'

type StateApi = {
  load: (name: string) => Promise<{ success: boolean; data?: string | null; error?: string }>
  save: (name: string, data: string) => Promise<{ success: boolean; error?: string }>
  remove: (name: string) => Promise<{ success: boolean; error?: string }>
}

function stateApi(): StateApi | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { api?: { state?: StateApi } }).api?.state ?? null
}

/**
 * Zustand storage backed by the main process state directory. An unreadable
 * file is copied aside before the store falls back to defaults, so nothing
 * the user had is silently lost. When the file cannot be read at all (for
 * example EACCES or EIO), the store runs on defaults but never writes over
 * that file until a later read succeeds.
 */
export function createStateStorage<S>(api: () => StateApi | null = stateApi): PersistStorage<S> {
  const readFailed = new Set<string>()
  return {
    getItem: async (name) => {
      const state = api()
      if (!state) return null
      const result = await state.load(name)
      if (!result.success) {
        readFailed.add(name)
        console.error(`[state] could not read ${name}; it will not be overwritten this session:`, result.error)
        return null
      }
      readFailed.delete(name)
      if (!result.data) return null
      try {
        return JSON.parse(result.data) as StorageValue<S>
      } catch {
        await state.save(`${name}.unreadable-${Date.now()}`, result.data)
        return null
      }
    },
    setItem: async (name, value) => {
      if (readFailed.has(name)) return
      await api()?.save(name, JSON.stringify(value))
    },
    removeItem: async (name) => {
      if (readFailed.has(name)) return
      await api()?.remove(name)
    },
  }
}

// -- Charger configs ---------------------------------------------------------

function normalizeConnector(saved: Partial<ConnectorConfig>, fallback: ConnectorConfig): ConnectorConfig {
  const merged = { ...fallback, ...saved } as ConnectorConfig
  return { ...merged, maxPowerKw: clampConnectorPowerKw(merged, merged.maxPowerKw) }
}

function normalizeEvses(saved: unknown, defaults: EvseConfig[]): EvseConfig[] {
  if (!Array.isArray(saved) || saved.length === 0) return defaults
  const fallbackConnector = defaults[defaults.length - 1].connectors[0]
  return saved
    .filter((evse): evse is EvseConfig => typeof evse?.id === 'number')
    .map((evse) => {
      const fallback = defaults.find((d) => d.id === evse.id)?.connectors[0] ?? fallbackConnector
      const connectors = Array.isArray(evse.connectors) && evse.connectors.length > 0
        ? evse.connectors.map((c) => normalizeConnector(c, fallback))
        : [{ ...fallback }]
      return { ...evse, connectors }
    })
}

/**
 * Complete a saved charger config with the current defaults: fields added
 * after it was saved get their default, everything the user set is kept.
 */
export function normalizeChargerConfig(saved: Partial<ChargerConfig> | undefined, defaults: ChargerConfig): ChargerConfig {
  if (!saved || typeof saved !== 'object') return defaults
  return {
    ...defaults,
    ...saved,
    evses: normalizeEvses(saved.evses, defaults.evses),
  }
}

// -- Device model / configuration keys --------------------------------------

/**
 * Restore saved OCPP 1.6 configuration keys over the defaults. Values the
 * user or CSMS changed are kept. Readonly keys (flag and value) always come
 * from the defaults, so a newer build's value is never masked by an old save.
 * Keys added after the save get their default, and custom keys the user
 * added are kept.
 */
export function mergeConfigKeys(defaults: ConfigKey[], saved: unknown): ConfigKey[] {
  if (!Array.isArray(saved)) return defaults
  const savedByKey = new Map<string, ConfigKey>()
  for (const entry of saved) {
    if (entry && typeof entry.key === 'string' && typeof entry.value === 'string') savedByKey.set(entry.key, entry)
  }
  const merged = defaults.map((d) => {
    const s = savedByKey.get(d.key)
    return s && !d.readonly ? { ...d, value: s.value } : d
  })
  const known = new Set(defaults.map((d) => d.key))
  for (const [key, entry] of savedByKey) {
    if (!known.has(key)) merged.push({ key, value: entry.value, readonly: Boolean(entry.readonly) })
  }
  return merged
}

/** Live values that must come from now, never from a previous run. */
const LIVE_VARIABLES = new Set(['ClockCtrlr/DateTime'])

/**
 * ReadOnly to the CSMS but set by the simulator itself from the charger preset
 * the user picked (ChargerConfig forceSetVariable), so they are the user's
 * values and survive a restart.
 */
const SIMULATOR_SET_VARIABLES = new Set(['ChargingStation/VendorName', 'ChargingStation/Model', 'ChargingStation/Power'])

/**
 * Restore saved OCPP 2.x device model values over the defaults. Metadata
 * (mutability, type, unit) always comes from the defaults, and so does the
 * value of a ReadOnly variable, except the ones the simulator sets from the
 * chosen preset.
 */
export function mergeDeviceVariables(defaults: DeviceVariable[], saved: unknown): DeviceVariable[] {
  if (!Array.isArray(saved)) return defaults
  const savedValues = new Map<string, string>()
  for (const entry of saved) {
    if (entry && typeof entry.component === 'string' && typeof entry.variable === 'string' && typeof entry.value === 'string') {
      savedValues.set(`${entry.component}/${entry.variable}`, entry.value)
    }
  }
  return defaults.map((d) => {
    const id = `${d.component}/${d.variable}`
    const value = savedValues.get(id)
    if (value === undefined || LIVE_VARIABLES.has(id)) return d
    if (d.mutability === 'ReadOnly' && !SIMULATOR_SET_VARIABLES.has(id)) return d
    return { ...d, value }
  })
}
