// ---------------------------------------------------------------------------
// EVSE Runtime State Types
// ---------------------------------------------------------------------------
// Runtime (mutable) state for each EVSE: current status, live metrics,
// active transaction info, and charging-simulation flag.
// ---------------------------------------------------------------------------

// -- EVSE status (superset covering v1.6 and v2.0.1 / v2.1) ----------------

export type EvseStatus =
  | 'Available'
  | 'Preparing'
  | 'Charging'
  | 'SuspendedEVSE'
  | 'SuspendedEV'
  | 'Finishing'
  | 'Reserved'
  | 'Unavailable'
  | 'Faulted'
  | 'Occupied' // v2.0.1+ maps Charging/Preparing/etc to Occupied

// -- Real-time electrical metrics -------------------------------------------

export interface EvseMetrics {
  /** Active power in kW */
  powerKw: number
  /** Cumulative energy delivered in Wh */
  energyWh: number
  /** State of Charge 0-100 (if available from EV) */
  soc: number
  /** Voltage in V */
  voltage: number
  /** Current in A */
  current: number
  /** Temperature in Celsius */
  temperature: number
  /** Grid frequency in Hz (optional) */
  frequency?: number
}

// -- Active transaction info ------------------------------------------------

export interface TransactionInfo {
  /** Transaction ID (number for v1.6, string for v2.0.1 / v2.1) */
  transactionId: string | number
  /** ID tag / token used to start */
  idTag: string
  /** ISO 8601 start timestamp */
  startTime: string
  /** Meter reading at transaction start (Wh) */
  startMeterWh: number
  /** Sequence number for TransactionEvent (v2.0.1+) */
  seqNo: number
}

// -- Combined EVSE runtime state --------------------------------------------

export interface EvseState {
  /** EVSE identifier (1-based) */
  evseId: number
  /** Current status */
  status: EvseStatus
  /** Live metrics */
  metrics: EvseMetrics
  /** Active transaction (null when idle) */
  transaction: TransactionInfo | null
  /** Whether the charging power-curve simulation loop is active */
  isChargingSimActive: boolean
  /** Current error code (e.g. 'NoError', 'GroundFailure', etc.) */
  errorCode: string
  /** Selected EV profile name (optional) */
  evProfile?: string
  /** Initial SoC (%) for next charging session (optional, default random) */
  initialSoc?: number
}
