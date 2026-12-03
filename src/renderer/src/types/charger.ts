// ---------------------------------------------------------------------------
// Charger Configuration Types
// ---------------------------------------------------------------------------
// Static configuration for a simulated charger: connector topology,
// electrical limits, EVSE layout, connection settings, and behavioral tuning.
// ---------------------------------------------------------------------------

import type { OcppVersion } from './ocpp'

// -- Connector type identifiers (OCPP 2.0.1 / 2.1 ConnectorEnumType) -------

export type ConnectorType =
  | 'cCCS1'
  | 'cCCS2'
  | 'cChaoJi'
  | 'cTesla'
  | 'cType1'
  | 'cType2'
  | 'cGBT'
  | 'sType1'
  | 'sType2'
  | 'sType3'

// -- Charger type -----------------------------------------------------------

export type ChargerType = 'AC' | 'DC' | 'AC_DC'

// -- Phase configuration for AC connectors ----------------------------------

export interface PhaseConfig {
  /** Number of phases: 1 or 3 */
  count: 1 | 3
  /** Phase rotation, e.g. "RST" */
  rotation?: string
}

// -- Single connector configuration -----------------------------------------

export interface ConnectorConfig {
  /** Connector id (1-based, unique within EVSE) */
  id: number
  /** Physical connector type */
  type: ConnectorType
  /** Maximum power in kW */
  maxPowerKw: number
  /** Maximum voltage in V */
  maxVoltage: number
  /** Maximum amperage in A */
  maxAmperage: number
  /** Phase configuration (AC only) */
  phaseConfig?: PhaseConfig
}

// -- EVSE configuration (groups one or more connectors) ---------------------

export interface EvseConfig {
  /** EVSE id (1-based, unique within charger) */
  id: number
  /** Connectors belonging to this EVSE */
  connectors: ConnectorConfig[]
}

// -- Full charger configuration ---------------------------------------------

export interface ChargerConfig {
  // Identity
  /** Unique charge-point / charging-station identifier */
  chargePointId: string
  /** Vendor / manufacturer name */
  vendor: string
  /** Model name */
  model: string
  /** Serial number of the charging station */
  serialNumber: string
  /** Firmware version */
  firmwareVersion: string
  /** Meter type identifier */
  meterType?: string
  /** Meter serial number */
  meterSerialNumber?: string
  /** SIM ICCID (optional) */
  iccid?: string
  /** SIM IMSI (optional) */
  imsi?: string
  /** Charger type (AC / DC / AC_DC) */
  chargerType: ChargerType

  // Topology
  /** EVSE configuration array */
  evses: EvseConfig[]

  // Connection
  /** WebSocket server URL (e.g. ws://127.0.0.1:9000/) */
  serverUrl: string
  /** OCPP version to negotiate */
  ocppVersion: OcppVersion
  /** Basic-auth username (typically same as chargePointId) */
  authUsername?: string
  /** Basic-auth password / AuthorizationKey */
  authPassword?: string
  /** When true, authPassword is a hex-encoded OCPP 1.6 AuthorizationKey */
  isAuthKeyHex?: boolean
  /**
   * OCPP Security Profile (per OCPP 2.0.1 spec, Section A00):
   *   1 = Unsecured transport + Basic Auth (ws://, trusted networks only)
   *   2 = TLS + Basic Auth (wss://, production standard)
   *   3 = TLS + Client Certificates (wss://, mutual TLS, NO Basic Auth)
   */
  securityProfile: 1 | 2 | 3
  /** Absolute path to CA / server certificate file (PEM/DER) for P2/P3 TLS verification */
  tlsCaCertPath?: string
  /** Absolute path to client certificate file (PEM) for P3 mutual TLS */
  tlsClientCertPath?: string
  /** Absolute path to client private key file (PEM) for P3 mutual TLS */
  tlsClientKeyPath?: string

  // Behavior
  /** Heartbeat interval in seconds (overridden by CSMS BootNotification response) */
  heartbeatIntervalSec: number
  /** MeterValues reporting interval in seconds */
  meterValueIntervalSec: number
  /** Request timeout in milliseconds */
  requestTimeoutMs: number
  /** Whether to auto-send BootNotification on connect */
  autoBootOnConnect: boolean
  /** Whether to auto-reconnect on disconnect */
  autoReconnect: boolean
  /** Reconnect delay in milliseconds */
  reconnectDelayMs: number
}
