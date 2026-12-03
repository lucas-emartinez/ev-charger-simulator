// ---------------------------------------------------------------------------
// Application Constants
// ---------------------------------------------------------------------------
// Centralized constants for status colors, labels, connector metadata,
// and default configuration values used across the simulator UI.
// ---------------------------------------------------------------------------

import type { EvseStatus } from '@/types/evse'
import type { ConnectorType } from '@/types/charger'

// -- Status → CSS custom property mapping -----------------------------------

export const STATUS_COLORS: Record<EvseStatus, string> = {
  Available: 'var(--color-status-available)',
  Preparing: 'var(--color-status-preparing)',
  Charging: 'var(--color-status-charging)',
  SuspendedEVSE: 'var(--color-status-suspended)',
  SuspendedEV: 'var(--color-status-suspended)',
  Finishing: 'var(--color-status-finishing)',
  Reserved: 'var(--color-status-reserved)',
  Unavailable: 'var(--color-status-unavailable)',
  Faulted: 'var(--color-status-faulted)',
  Occupied: 'var(--color-status-occupied)',
}

export const STATUS_LABELS: Record<EvseStatus, string> = {
  Available: 'Available',
  Preparing: 'Preparing',
  Charging: 'Charging',
  SuspendedEVSE: 'Suspended (EVSE)',
  SuspendedEV: 'Suspended (EV)',
  Finishing: 'Finishing',
  Reserved: 'Reserved',
  Unavailable: 'Unavailable',
  Faulted: 'Faulted',
  Occupied: 'Occupied',
}

// -- Connector labels and icons ---------------------------------------------

export const CONNECTOR_LABELS: Record<ConnectorType, string> = {
  cCCS1: 'CCS1 (DC)',
  cCCS2: 'CCS2 (DC)',
  cChaoJi: 'ChaoJi (DC)',
  cTesla: 'Tesla (DC)',
  cType1: 'Type 1 cable (AC)',
  cType2: 'Type 2 cable (AC)',
  cGBT: 'GB/T (DC)',
  sType1: 'Type 1 socket (AC)',
  sType2: 'Type 2 socket (AC)',
  sType3: 'Type 3 socket (AC)',
}

export const CONNECTOR_ICONS: Record<string, string> = {
  cCCS1: '⚡',
  cCCS2: '⚡',
  cChaoJi: '⚡',
  cTesla: '⚡',
  cType1: '🔌',
  cType2: '🔌',
  cGBT: '⚡',
  sType1: '🔌',
  sType2: '🔌',
  sType3: '🔌',
}

// -- Default configuration values -------------------------------------------

export const DEFAULT_HEARTBEAT_INTERVAL = 30
export const DEFAULT_METRICS_INTERVAL = 5
export const DEFAULT_SERVER_URL = 'ws://127.0.0.1:9000/'
export const MAX_LOG_ENTRIES = 10_000
export const RECONNECT_DELAY_MS = 5_000
export const REQUEST_TIMEOUT_MS = 30_000
