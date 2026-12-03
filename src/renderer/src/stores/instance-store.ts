// ---------------------------------------------------------------------------
// Instance Store — Multi-Charger State Management
// ---------------------------------------------------------------------------
// Consolidated Zustand store that holds all charger instances in a single
// Record<string, ChargerInstance>. Replaces the per-concern stores
// (charger-store, connection-store, evse-store, message-store, network-store)
// with a unified, instance-scoped structure for multi-tab support.
// ---------------------------------------------------------------------------

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type {
  ChargerConfig,
  EvseConfig,
  ConnectorConfig,
} from '@/types/charger'
import type {
  EvseState,
  EvseStatus,
  EvseMetrics,
  TransactionInfo,
} from '@/types/evse'
import {
  DEFAULT_HEARTBEAT_INTERVAL,
  DEFAULT_METRICS_INTERVAL,
  DEFAULT_SERVER_URL,
  MAX_LOG_ENTRIES,
  RECONNECT_DELAY_MS,
  REQUEST_TIMEOUT_MS,
} from '@/lib/constants'
import { shortId, generateId } from '@/lib/uuid'
import { redact, redactRaw } from '../../../shared/redact'
import { clampConnectorPowerKw } from '@/simulation/power-limit'
import { createStateStorage, normalizeChargerConfig } from './persisted-state'

// ---------------------------------------------------------------------------
// Connection types
// ---------------------------------------------------------------------------

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'

export interface PendingRequest {
  messageId: string
  action: string
  sentAt: number
  timeoutMs: number
}

export interface ConnectionState {
  status: ConnectionStatus
  error: string | null
  connectedAt: number | null
  lastHeartbeat: number | null
  pendingRequests: Record<string, PendingRequest>
  /** Current reconnect attempt number (0 = not reconnecting) */
  reconnectAttempt: number
  /** Ms until next reconnect attempt */
  nextRetryMs: number | null
}

// ---------------------------------------------------------------------------
// Message types
// ---------------------------------------------------------------------------

export type MessageDirection = 'sent' | 'received' | 'error' | 'info'

export interface MessageLogEntry {
  id: string
  timestamp: number
  direction: MessageDirection
  action: string
  messageId: string
  payload: unknown
  raw: string
}

export interface MessageFilter {
  direction?: MessageDirection
  action?: string
  search?: string
}

// ---------------------------------------------------------------------------
// Network types
// ---------------------------------------------------------------------------

export interface NetworkSettings {
  latencyMs: number
  packetLossPct: number
  autoDisconnectMs: number
  bandwidthMsgPerSec: number
  autoDisconnectEnabled: boolean
}

export interface NetworkStats {
  droppedPackets: number
  totalPackets: number
  connectionDrops: number
  avgLatencyMs: number
}

// ---------------------------------------------------------------------------
// Charger Instance
// ---------------------------------------------------------------------------

export interface ChargerInstance {
  id: string
  label: string
  config: ChargerConfig
  connection: ConnectionState
  evses: Record<number, EvseState>
  messages: MessageLogEntry[]
  isAutoMetrics: boolean
  network: {
    settings: NetworkSettings
    stats: NetworkStats
  }
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const DEFAULT_EVSES: EvseConfig[] = [
  {
    id: 1,
    connectors: [
      {
        id: 1,
        type: 'cCCS2',
        maxPowerKw: 150,
        maxVoltage: 500,
        maxAmperage: 300,
      },
    ],
  },
  {
    id: 2,
    connectors: [
      {
        id: 1,
        type: 'sType2',
        maxPowerKw: 22,
        maxVoltage: 400,
        maxAmperage: 32,
        phaseConfig: { count: 3 },
      },
    ],
  },
]

const DEFAULT_METRICS: EvseMetrics = {
  powerKw: 0,
  energyWh: 0,
  soc: 0,
  voltage: 0,
  current: 0,
  temperature: 25,
}

const DEFAULT_NETWORK_SETTINGS: NetworkSettings = {
  latencyMs: 0,
  packetLossPct: 0,
  autoDisconnectMs: 0,
  bandwidthMsgPerSec: 100,
  autoDisconnectEnabled: false,
}

const INITIAL_NETWORK_STATS: NetworkStats = {
  droppedPackets: 0,
  totalPackets: 0,
  connectionDrops: 0,
  avgLatencyMs: 0,
}

const INITIAL_CONNECTION: ConnectionState = {
  status: 'disconnected',
  error: null,
  connectedAt: null,
  lastHeartbeat: null,
  pendingRequests: {},
  reconnectAttempt: 0,
  nextRetryMs: null,
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function padLabel(n: number): string {
  return `SIM-${String(n).padStart(3, '0')}`
}

function createDefaultConfig(n: number): ChargerConfig {
  const label = padLabel(n)
  return {
    chargePointId: label,
    vendor: 'EVChargerSim',
    model: 'Simulator V2',
    serialNumber: `SIM-V2-${String(n).padStart(3, '0')}`,
    firmwareVersion: '1.0.0',
    chargerType: 'AC_DC',
    evses: DEFAULT_EVSES.map((e) => ({
      ...e,
      connectors: e.connectors.map((c) => ({ ...c })),
    })),
    serverUrl: DEFAULT_SERVER_URL,
    ocppVersion: '2.0.1',
    authUsername: '',
    authPassword: '',
    isAuthKeyHex: false,
    securityProfile: 1,
    heartbeatIntervalSec: DEFAULT_HEARTBEAT_INTERVAL,
    meterValueIntervalSec: DEFAULT_METRICS_INTERVAL,
    requestTimeoutMs: REQUEST_TIMEOUT_MS,
    autoBootOnConnect: true,
    autoReconnect: true,
    reconnectDelayMs: RECONNECT_DELAY_MS,
  }
}

function createEvseState(evseId: number): EvseState {
  return {
    evseId,
    status: 'Available',
    metrics: { ...DEFAULT_METRICS },
    transaction: null,
    isChargingSimActive: false,
    errorCode: 'NoError',
  }
}

function initEvsesFromConfig(configs: EvseConfig[]): Record<number, EvseState> {
  const evses: Record<number, EvseState> = {}
  for (const config of configs) {
    evses[config.id] = createEvseState(config.id)
  }
  return evses
}

function createInstance(n: number): ChargerInstance {
  const config = createDefaultConfig(n)
  return {
    id: shortId(),
    label: padLabel(n),
    config,
    connection: { ...INITIAL_CONNECTION, pendingRequests: {} },
    evses: initEvsesFromConfig(config.evses),
    messages: [],
    isAutoMetrics: false,
    network: {
      settings: { ...DEFAULT_NETWORK_SETTINGS },
      stats: { ...INITIAL_NETWORK_STATS },
    },
  }
}

/**
 * Immutably update a top-level field of an instance within the instances
 * record. Returns the same record reference if the instance doesn't exist.
 */
function updateInstanceField<K extends keyof ChargerInstance>(
  instances: Record<string, ChargerInstance>,
  id: string,
  field: K,
  updater: (current: ChargerInstance[K]) => ChargerInstance[K],
): Record<string, ChargerInstance> {
  const instance = instances[id]
  if (!instance) return instances
  return {
    ...instances,
    [id]: { ...instance, [field]: updater(instance[field]) },
  }
}

/**
 * Immutably update a nested EVSE inside an instance.
 */
function updateEvseById(
  evses: Record<number, EvseState>,
  evseId: number,
  updater: (evse: EvseState) => Partial<EvseState>,
): Record<number, EvseState> {
  const existing = evses[evseId]
  if (!existing) return evses
  return {
    ...evses,
    [evseId]: { ...existing, ...updater(existing) },
  }
}

// ---------------------------------------------------------------------------
// Store interface
// ---------------------------------------------------------------------------

interface InstanceStore {
  // -- State ----------------------------------------------------------------
  instances: Record<string, ChargerInstance>
  activeInstanceId: string
  tabOrder: string[]
  instanceCounter: number

  // -- Instance management --------------------------------------------------
  addInstance: () => string
  removeInstance: (id: string) => void
  setActive: (id: string) => void
  getActive: () => ChargerInstance | undefined
  getInstance: (id: string) => ChargerInstance | undefined

  // -- Config mutations (scoped by instance id) -----------------------------
  updateConfig: (id: string, partial: Partial<ChargerConfig>) => void
  addEvse: (id: string) => void
  removeEvse: (id: string, evseId: number) => void
  updateEvse: (id: string, evseId: number, partial: Partial<EvseConfig>) => void
  addConnector: (id: string, evseId: number) => void
  removeConnector: (id: string, evseId: number, connectorId: number) => void
  updateConnector: (
    id: string,
    evseId: number,
    connectorId: number,
    partial: Partial<ConnectorConfig>,
  ) => void
  resetConfig: (id: string) => void

  // -- Connection mutations (scoped by instance id) -------------------------
  setConnectionStatus: (id: string, status: ConnectionStatus) => void
  setReconnecting: (id: string, attempt: number, nextRetryMs: number) => void
  setConnectionError: (id: string, error: string | null) => void
  setConnectedAt: (id: string, timestamp: number | null) => void
  heartbeatReceived: (id: string) => void
  addPendingRequest: (id: string, req: Omit<PendingRequest, 'timeoutMs'>) => void
  resolvePendingRequest: (id: string, messageId: string) => void
  rejectPendingRequest: (id: string, messageId: string, error: string) => void
  resetConnection: (id: string) => void

  // -- EVSE mutations (scoped by instance id) -------------------------------
  initEvses: (id: string, configs: EvseConfig[]) => void
  updateEvseStatus: (id: string, evseId: number, status: EvseStatus) => void
  updateEvseMetrics: (id: string, evseId: number, metrics: Partial<EvseMetrics>) => void
  startTransaction: (id: string, evseId: number, transaction: TransactionInfo) => void
  stopTransaction: (id: string, evseId: number) => void
  setEvseFault: (id: string, evseId: number, errorCode: string) => void
  clearEvseFault: (id: string, evseId: number) => void
  setChargingSimActive: (id: string, evseId: number, active: boolean) => void
  setEvProfile: (id: string, evseId: number, profile: string | undefined) => void
  setInitialSoc: (id: string, evseId: number, soc: number | undefined) => void
  resetEvses: (id: string) => void

  // -- Message mutations (scoped by instance id) ----------------------------
  addMessage: (id: string, entry: Omit<MessageLogEntry, 'id' | 'timestamp'>) => void
  clearMessages: (id: string) => void
  getFilteredMessages: (id: string, filter: MessageFilter) => MessageLogEntry[]

  // -- Auto metrics ---------------------------------------------------------
  setAutoMetrics: (id: string, active: boolean) => void

  // -- Network mutations (scoped by instance id) ----------------------------
  updateNetworkSettings: (id: string, partial: Partial<NetworkSettings>) => void
  resetNetworkSettings: (id: string) => void
  incrementDropped: (id: string) => void
  incrementTotal: (id: string) => void
  incrementConnectionDrops: (id: string) => void
  updateAvgLatency: (id: string, ms: number) => void
  resetNetworkStats: (id: string) => void
}

// ---------------------------------------------------------------------------
// Persistence — custom async storage via Electron IPC
// ---------------------------------------------------------------------------

/**
 * File the charger tabs survive restarts in. It lives in the main process
 * state directory; older builds kept it among the user's saved configs and
 * the main process moves it over on first load (see main/state-store.ts).
 */
export const INSTANCES_FILENAME = 'instances-state.json'

/** Bump when the persisted shape changes, and handle the old one in migrate. */
const INSTANCES_STATE_VERSION = 1

/**
 * Shape of the persisted (serializable) data.
 * Runtime state (connection, evses, messages, network stats) is excluded.
 */
interface PersistedInstanceState {
  instances: Record<string, { id: string; label: string; config: ChargerConfig }>
  activeInstanceId: string
  tabOrder: string[]
  instanceCounter: number
}

// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------

const firstInstance = createInstance(1)

export const useInstanceStore = create<InstanceStore>()(
  persist<InstanceStore, [], [], PersistedInstanceState>(
    (set, get) => ({
  // -- Initial state --------------------------------------------------------

  instances: { [firstInstance.id]: firstInstance },
  activeInstanceId: firstInstance.id,
  tabOrder: [firstInstance.id],
  instanceCounter: 1,

  // -- Instance management --------------------------------------------------

  addInstance: () => {
    const nextCounter = get().instanceCounter + 1
    const instance = createInstance(nextCounter)

    set((state) => ({
      instances: { ...state.instances, [instance.id]: instance },
      tabOrder: [...state.tabOrder, instance.id],
      activeInstanceId: instance.id,
      instanceCounter: nextCounter,
    }))

    return instance.id
  },

  removeInstance: (id) =>
    set((state) => {
      const ids = state.tabOrder
      // Prevent removing the last instance
      if (ids.length <= 1) return state

      const { [id]: _, ...remaining } = state.instances
      const newTabOrder = ids.filter((tabId) => tabId !== id)

      // If we're removing the active tab, switch to an adjacent one
      let newActiveId = state.activeInstanceId
      if (newActiveId === id) {
        const removedIndex = ids.indexOf(id)
        newActiveId =
          removedIndex >= newTabOrder.length
            ? newTabOrder[newTabOrder.length - 1]
            : newTabOrder[removedIndex]
      }

      return {
        instances: remaining,
        tabOrder: newTabOrder,
        activeInstanceId: newActiveId,
      }
    }),

  setActive: (id) =>
    set((state) => {
      if (!state.instances[id]) return state
      return { activeInstanceId: id }
    }),

  getActive: () => {
    const state = get()
    return state.instances[state.activeInstanceId]
  },

  getInstance: (id) => get().instances[id],

  // -- Config mutations -----------------------------------------------------

  updateConfig: (id, partial) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'config', (config) => {
        const merged = { ...config, ...partial }

        // Auto-switch ws:// <-> wss:// when securityProfile changes
        if ('securityProfile' in partial && partial.securityProfile !== undefined) {
          const profile = partial.securityProfile
          if (profile >= 2 && merged.serverUrl.startsWith('ws://')) {
            merged.serverUrl = 'wss://' + merged.serverUrl.slice(5)
          } else if (profile === 1 && merged.serverUrl.startsWith('wss://')) {
            merged.serverUrl = 'ws://' + merged.serverUrl.slice(6)
          }
        }

        // Clear cert paths when downgrading profile
        if ('securityProfile' in partial && partial.securityProfile !== undefined) {
          const profile = partial.securityProfile
          if (profile < 2) {
            merged.tlsCaCertPath = undefined
            merged.tlsClientCertPath = undefined
            merged.tlsClientKeyPath = undefined
          } else if (profile < 3) {
            merged.tlsClientCertPath = undefined
            merged.tlsClientKeyPath = undefined
          }
        }

        return merged
      }),
    })),

  addEvse: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'config', (config) => {
        const nextId =
          config.evses.length > 0
            ? Math.max(...config.evses.map((e) => e.id)) + 1
            : 1

        const newEvse: EvseConfig = {
          id: nextId,
          connectors: [
            {
              id: 1,
              type: 'sType2',
              maxPowerKw: 22,
              maxVoltage: 400,
              maxAmperage: 32,
              phaseConfig: { count: 3 },
            },
          ],
        }

        return { ...config, evses: [...config.evses, newEvse] }
      }),
    })),

  removeEvse: (id, evseId) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'config', (config) => ({
        ...config,
        evses: config.evses.filter((e) => e.id !== evseId),
      })),
    })),

  updateEvse: (id, evseId, partial) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'config', (config) => ({
        ...config,
        evses: config.evses.map((e) =>
          e.id === evseId ? { ...e, ...partial } : e,
        ),
      })),
    })),

  addConnector: (id, evseId) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'config', (config) => ({
        ...config,
        evses: config.evses.map((evse) => {
          if (evse.id !== evseId) return evse

          const nextConnId =
            evse.connectors.length > 0
              ? Math.max(...evse.connectors.map((c) => c.id)) + 1
              : 1

          const newConnector: ConnectorConfig = {
            id: nextConnId,
            type: 'sType2',
            maxPowerKw: 22,
            maxVoltage: 400,
            maxAmperage: 32,
            phaseConfig: { count: 3 },
          }

          return { ...evse, connectors: [...evse.connectors, newConnector] }
        }),
      })),
    })),

  removeConnector: (id, evseId, connectorId) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'config', (config) => ({
        ...config,
        evses: config.evses.map((evse) => {
          if (evse.id !== evseId) return evse
          return {
            ...evse,
            connectors: evse.connectors.filter((c) => c.id !== connectorId),
          }
        }),
      })),
    })),

  updateConnector: (id, evseId, connectorId, partial) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'config', (config) => ({
        ...config,
        evses: config.evses.map((evse) => {
          if (evse.id !== evseId) return evse
          return {
            ...evse,
            connectors: evse.connectors.map((c) => {
              if (c.id !== connectorId) return c
              const merged = { ...c, ...partial }
              // Max power can never exceed what the voltage/current ratings allow
              return { ...merged, maxPowerKw: clampConnectorPowerKw(merged, merged.maxPowerKw) }
            }),
          }
        }),
      })),
    })),

  resetConfig: (id) =>
    set((state) => {
      const instance = state.instances[id]
      if (!instance) return state
      // Extract the counter from the current label to maintain identity
      const n = parseInt(instance.label.replace('SIM-', ''), 10) || 1
      return {
        instances: updateInstanceField(state.instances, id, 'config', () =>
          createDefaultConfig(n),
        ),
      }
    }),

  // -- Connection mutations -------------------------------------------------

  setConnectionStatus: (id, status) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', (conn) => ({
        ...conn,
        status,
        // Clear error + reconnect state when we successfully connect
        ...(status === 'connected' ? { error: null, reconnectAttempt: 0, nextRetryMs: null } : {}),
      })),
    })),

  setReconnecting: (id, attempt, nextRetryMs) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', (conn) => ({
        ...conn,
        status: 'reconnecting' as ConnectionStatus,
        reconnectAttempt: attempt,
        nextRetryMs,
      })),
    })),

  setConnectionError: (id, error) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', (conn) => ({
        ...conn,
        error,
        status: error ? 'error' : conn.status,
      })),
    })),

  setConnectedAt: (id, timestamp) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', (conn) => ({
        ...conn,
        connectedAt: timestamp,
      })),
    })),

  heartbeatReceived: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', (conn) => ({
        ...conn,
        lastHeartbeat: Date.now(),
      })),
    })),

  addPendingRequest: (id, req) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', (conn) => ({
        ...conn,
        pendingRequests: {
          ...conn.pendingRequests,
          [req.messageId]: { ...req, timeoutMs: REQUEST_TIMEOUT_MS },
        },
      })),
    })),

  resolvePendingRequest: (id, messageId) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', (conn) => {
        const { [messageId]: _, ...remaining } = conn.pendingRequests
        return { ...conn, pendingRequests: remaining }
      }),
    })),

  rejectPendingRequest: (id, messageId, _error) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', (conn) => {
        const { [messageId]: _, ...remaining } = conn.pendingRequests
        return { ...conn, pendingRequests: remaining }
      }),
    })),

  resetConnection: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'connection', () => ({
        ...INITIAL_CONNECTION,
        pendingRequests: {},
      })),
    })),

  // -- EVSE mutations -------------------------------------------------------

  initEvses: (id, configs) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', () =>
        initEvsesFromConfig(configs),
      ),
    })),

  updateEvseStatus: (id, evseId, status) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, () => ({ status })),
      ),
    })),

  updateEvseMetrics: (id, evseId, metrics) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, (evse) => ({
          metrics: { ...evse.metrics, ...metrics },
        })),
      ),
    })),

  startTransaction: (id, evseId, transaction) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, () => ({
          transaction,
          status: 'Charging' as EvseStatus,
          isChargingSimActive: true,
        })),
      ),
    })),

  stopTransaction: (id, evseId) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, () => ({
          transaction: null,
          status: 'Available' as EvseStatus,
          isChargingSimActive: false,
          metrics: { ...DEFAULT_METRICS },
        })),
      ),
    })),

  setEvseFault: (id, evseId, errorCode) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, () => ({
          status: 'Faulted' as EvseStatus,
          errorCode,
          isChargingSimActive: false,
        })),
      ),
    })),

  clearEvseFault: (id, evseId) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, () => ({
          status: 'Available' as EvseStatus,
          errorCode: 'NoError',
        })),
      ),
    })),

  setChargingSimActive: (id, evseId, active) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, () => ({
          isChargingSimActive: active,
        })),
      ),
    })),

  setEvProfile: (id, evseId, profile) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, () => ({
          evProfile: profile,
        })),
      ),
    })),

  setInitialSoc: (id, evseId, soc) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', (evses) =>
        updateEvseById(evses, evseId, () => ({
          initialSoc: soc,
        })),
      ),
    })),

  resetEvses: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'evses', () => ({})),
    })),

  // -- Message mutations ----------------------------------------------------

  addMessage: (id, entry) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'messages', (messages) => {
        // The console shows and copies these entries: secrets (AuthorizationKey,
        // BasicAuthPassword, tokens, private keys) are masked before they are stored.
        const newEntry: MessageLogEntry = {
          ...entry,
          payload: redact(entry.payload),
          raw: redactRaw(entry.raw),
          id: generateId(),
          timestamp: Date.now(),
        }

        const updated = [...messages, newEntry]

        // Ring buffer: trim from the front if we exceed max capacity
        if (updated.length > MAX_LOG_ENTRIES) {
          return updated.slice(updated.length - MAX_LOG_ENTRIES)
        }

        return updated
      }),
    })),

  clearMessages: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'messages', () => []),
    })),

  getFilteredMessages: (id, filter) => {
    const instance = get().instances[id]
    if (!instance) return []

    return instance.messages.filter((msg) => {
      if (filter.direction && msg.direction !== filter.direction) {
        return false
      }
      if (filter.action && !msg.action.toLowerCase().includes(filter.action.toLowerCase())) {
        return false
      }
      if (filter.search) {
        const term = filter.search.toLowerCase()
        const matchesAction = msg.action.toLowerCase().includes(term)
        const matchesRaw = msg.raw.toLowerCase().includes(term)
        const matchesId = msg.messageId.toLowerCase().includes(term)
        if (!matchesAction && !matchesRaw && !matchesId) {
          return false
        }
      }
      return true
    })
  },

  // -- Auto metrics ----------------------------------------------------------

  setAutoMetrics: (id, active) =>
    set((state) => {
      const instance = state.instances[id]
      if (!instance) return state
      return {
        instances: {
          ...state.instances,
          [id]: { ...instance, isAutoMetrics: active },
        },
      }
    }),

  // -- Network mutations ----------------------------------------------------

  updateNetworkSettings: (id, partial) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'network', (network) => ({
        ...network,
        settings: { ...network.settings, ...partial },
      })),
    })),

  resetNetworkSettings: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'network', (network) => ({
        ...network,
        settings: { ...DEFAULT_NETWORK_SETTINGS },
      })),
    })),

  incrementDropped: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'network', (network) => ({
        ...network,
        stats: {
          ...network.stats,
          droppedPackets: network.stats.droppedPackets + 1,
        },
      })),
    })),

  incrementTotal: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'network', (network) => ({
        ...network,
        stats: {
          ...network.stats,
          totalPackets: network.stats.totalPackets + 1,
        },
      })),
    })),

  incrementConnectionDrops: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'network', (network) => ({
        ...network,
        stats: {
          ...network.stats,
          connectionDrops: network.stats.connectionDrops + 1,
        },
      })),
    })),

  updateAvgLatency: (id, ms) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'network', (network) => {
        const { totalPackets, avgLatencyMs } = network.stats
        const newAvg =
          totalPackets > 0
            ? Math.round((avgLatencyMs * (totalPackets - 1) + ms) / totalPackets)
            : ms
        return {
          ...network,
          stats: { ...network.stats, avgLatencyMs: newAvg },
        }
      }),
    })),

  resetNetworkStats: (id) =>
    set((state) => ({
      instances: updateInstanceField(state.instances, id, 'network', (network) => ({
        ...network,
        stats: { ...INITIAL_NETWORK_STATS },
      })),
    })),
    }),
    {
      name: INSTANCES_FILENAME,
      version: INSTANCES_STATE_VERSION,
      storage: createStateStorage<PersistedInstanceState>(),
      // Version 0 (no version written) has the same shape; merge() completes
      // every config with the current defaults. Without a migrate function
      // Zustand would discard state saved under another version.
      migrate: (persisted) => persisted as PersistedInstanceState,

      /**
       * Only persist the serializable, user-configured portions.
       * Exclude: connection, evses runtime, messages, network stats.
       */
      partialize: (state): PersistedInstanceState => {
        const persistedInstances: PersistedInstanceState['instances'] = {}
        for (const [id, instance] of Object.entries(state.instances)) {
          persistedInstances[id] = {
            id: instance.id,
            label: instance.label,
            config: instance.config,
          }
        }
        return {
          instances: persistedInstances,
          activeInstanceId: state.activeInstanceId,
          tabOrder: state.tabOrder,
          instanceCounter: state.instanceCounter,
        }
      },

      /**
       * On hydration, reconstruct full ChargerInstance objects from the
       * persisted config-only data, filling in runtime defaults.
       */
      merge: (persisted, currentState) => {
        const saved = persisted as PersistedInstanceState | undefined
        if (!saved?.instances || !saved.tabOrder?.length) return currentState

        const hydratedInstances: Record<string, ChargerInstance> = {}
        for (const [id, partial] of Object.entries(saved.instances)) {
          const n = parseInt(String(partial.label ?? '').replace('SIM-', ''), 10) || 1
          const config = normalizeChargerConfig(partial.config, createDefaultConfig(n))
          hydratedInstances[id] = {
            id: partial.id ?? id,
            label: partial.label ?? padLabel(n),
            config,
            connection: { ...INITIAL_CONNECTION, pendingRequests: {} },
            evses: initEvsesFromConfig(config.evses),
            messages: [],
            isAutoMetrics: false,
            network: {
              settings: { ...DEFAULT_NETWORK_SETTINGS },
              stats: { ...INITIAL_NETWORK_STATS },
            },
          }
        }

        const tabOrder = saved.tabOrder.filter((tabId) => hydratedInstances[tabId])
        if (tabOrder.length === 0) return currentState
        return {
          ...currentState,
          instances: hydratedInstances,
          activeInstanceId: hydratedInstances[saved.activeInstanceId] ? saved.activeInstanceId : tabOrder[0],
          tabOrder,
          instanceCounter: Math.max(saved.instanceCounter ?? 0, tabOrder.length),
        }
      },
    },
  ),
)
