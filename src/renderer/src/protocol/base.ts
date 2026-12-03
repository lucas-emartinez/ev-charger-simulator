// ---------------------------------------------------------------------------
// Protocol Handler Interface
// ---------------------------------------------------------------------------
// Defines the contract every OCPP version handler must implement.
// The simulator core programs against this interface, so protocol
// specifics (v1.6 vs v2.0.1 vs v2.1) are fully encapsulated.
// ---------------------------------------------------------------------------

import type { OcppVersion, OcppSubprotocol } from '@/types/ocpp'
import type { ChargerConfig } from '@/types/charger'
import type { EvseStatus, EvseMetrics } from '@/types/evse'
import type { ChargingProfile, ChargingProfileRegistry, LimitOptions } from '../stores/charging-profile-store'

// ---------------------------------------------------------------------------
// Per-charger context handed to the incoming handlers
// ---------------------------------------------------------------------------

export interface ProtocolContext {
  /** Charging profiles installed on this charger instance */
  profiles: ChargingProfileRegistry
  /**
   * Rated power of an EVSE in kW (0 = the whole station), or null when the
   * EVSE does not exist.
   */
  ratedPowerKw: (evseId: number) => number | null
  /**
   * How the profiles of an EVSE are evaluated at a given time (transaction
   * start, amp conversion, the other EVSEs sharing the station maximum), the
   * same way the meter evaluates them.
   */
  limitOptions?: (evseId: number, now: Date) => LimitOptions
  /** Id of the transaction running on an EVSE, or null when there is none */
  activeTransactionId: (evseId: number) => string | number | null
}

// ---------------------------------------------------------------------------
// Side-effect discriminated union
// ---------------------------------------------------------------------------
// Each incoming handler returns typed side-effects so the caller (hook) can
// dispatch without re-parsing raw OCPP payloads. The `data` shapes are
// version-normalized — handlers translate v1.6 connectorId / v2.0.1 evseId
// into a single `evseId` field, etc.
// ---------------------------------------------------------------------------

export type SideEffect =
  | {
      type: 'REMOTE_START'
      data: { evseId: number; idTag: string; remoteStartId?: number; chargingProfile?: ChargingProfile }
    }
  | { type: 'REMOTE_STOP'; data: { transactionId: string | number } }
  | { type: 'RESET'; data: { resetType: string; evseId?: number } }
  | { type: 'CHANGE_AVAILABILITY'; data: { evseId?: number; operationalStatus: string } }
  | { type: 'TRIGGER_MESSAGE'; data: { requestedMessage: string; evseId?: number } }
  | { type: 'UNLOCK_CONNECTOR'; data: { evseId: number; connectorId?: number } }
  | { type: 'CLEAR_CACHE'; data: Record<string, never> }
  | { type: 'GET_BASE_REPORT'; data: { requestId: number; reportBase: string } }
  | { type: 'CONFIG_CHANGED'; data: { key: string; value: string } }
  | { type: 'SET_VARIABLES'; data: { setVariableData: unknown[] } }
  | { type: 'SET_CHARGING_PROFILE'; data: Record<string, unknown> }
  | { type: 'CLEAR_CHARGING_PROFILE'; data: Record<string, never> }
  | { type: 'RESERVE_NOW'; data: Record<string, unknown> }
  | { type: 'CANCEL_RESERVATION'; data: { reservationId: number } }
  | { type: 'SEND_LOCAL_LIST'; data: Record<string, never> }
  | { type: 'DATA_TRANSFER'; data: { vendorId?: unknown; messageId?: unknown; data?: unknown } }
  | { type: 'GET_DIAGNOSTICS'; data: Record<string, never> }
  | {
      type: 'UPDATE_FIRMWARE'
      data: { location?: string; firmware?: Record<string, unknown> }
    }
  | { type: 'GET_LOG'; data: Record<string, never> }
  | { type: 'INSTALL_CERTIFICATE'; data: Record<string, never> }
  | { type: 'SET_DISPLAY_MESSAGE'; data: Record<string, never> }
  | { type: 'GET_DISPLAY_MESSAGES'; data: Record<string, never> }
  | { type: 'CLEAR_DISPLAY_MESSAGE'; data: Record<string, never> }
  | { type: 'SET_NETWORK_PROFILE'; data: Record<string, never> }
  // v2.1 specific
  | { type: 'SET_DEFAULT_TARIFF'; data: { tariff?: unknown; evseId?: unknown } }
  | { type: 'GET_TARIFFS'; data: { evseId?: unknown } }
  | { type: 'USE_PRIORITY_CHARGING'; data: { transactionId?: unknown; activate?: unknown } }
  | { type: 'REQUEST_BATTERY_SWAP'; data: { evseId?: unknown } }
  | { type: 'CLEAR_DER_CONTROL'; data: { controlId?: unknown } }

/**
 * Result of handling an incoming CALL from the CSMS.
 */
export interface IncomingCallResult {
  /** Response payload to send back in a CALL_RESULT */
  response: Record<string, unknown>
  /** Optional state mutations the caller should apply */
  sideEffects?: SideEffect[]
}

/**
 * Version-specific OCPP protocol handler.
 *
 * Each implementation translates between the simulator's internal domain
 * model (ChargerConfig, EvseMetrics, EvseStatus ...) and the wire format
 * expected by the corresponding OCPP specification version.
 */
export interface OcppProtocolHandler {
  /** OCPP version this handler covers */
  readonly version: OcppVersion
  /** WebSocket sub-protocol string for negotiation */
  readonly subprotocol: OcppSubprotocol

  // -- Outgoing: Charger -> CSMS ------------------------------------------

  buildBootNotification(config: ChargerConfig): Record<string, unknown>
  buildHeartbeat(): Record<string, unknown>
  buildStatusNotification(
    evseId: number,
    connectorId: number,
    status: EvseStatus,
    errorCode?: string,
  ): Record<string, unknown>
  buildAuthorize(idTag: string): Record<string, unknown>
  buildStartTransaction(
    evseId: number,
    connectorId: number,
    idTag: string,
    meterStartWh: number,
  ): Record<string, unknown>
  buildStopTransaction(
    transactionId: string | number,
    meterStopWh: number,
    reason: string,
    idTag?: string,
  ): Record<string, unknown>
  buildMeterValues(
    evseId: number,
    connectorId: number,
    metrics: EvseMetrics,
    transactionId?: string | number,
  ): Record<string, unknown>
  buildTransactionEventUpdated(
    evseId: number,
    connectorId: number,
    metrics: EvseMetrics,
    transactionId: string,
    seqNo: number,
  ): Record<string, unknown>
  buildDataTransfer(
    vendorId: string,
    messageId?: string,
    data?: string,
  ): Record<string, unknown>

  // -- Incoming: CSMS -> Charger ------------------------------------------

  handleIncomingCall(
    action: string,
    payload: Record<string, unknown>,
  ): IncomingCallResult

  // -- Helpers ------------------------------------------------------------

  /**
   * Returns the version-correct action name for a given base action.
   * e.g. "StartTransaction" (v1.6) vs the same action through
   * "TransactionEvent" (v2.0.1+).
   */
  getActionName(baseAction: string): string
}
