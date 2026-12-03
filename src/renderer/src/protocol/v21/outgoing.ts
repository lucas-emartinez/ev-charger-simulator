// ---------------------------------------------------------------------------
// OCPP 2.1 Outgoing Messages (CS -> CSMS)
// ---------------------------------------------------------------------------
// Extends v2.0.1 outgoing messages with V2X-specific and ISO 15118-20
// features: costDetails in TransactionEvent, NotifyEVChargingNeeds,
// NotifyEVChargingSchedule, and preconditioningStatus.
// ---------------------------------------------------------------------------

import type { EvseMetrics } from '@/types/evse'
import type { ChargerConfig } from '@/types/charger'

// Re-export everything from v201 outgoing
export {
  buildBootNotification,
  buildHeartbeat,
  buildStatusNotification,
  buildAuthorize,
  buildMeterValues,
  buildMeterValueArray,
  buildDataTransfer,
  buildNotifyReport,
  buildSecurityEventNotification,
} from '../v201/outgoing'

export type {
  IdTokenTypeStr,
  TransactionEventType,
  TriggerReason,
  ChargingState,
} from '../v201/outgoing'

// -- TransactionEvent (extended for v2.1) -----------------------------------

import {
  buildTransactionEvent as buildTransactionEvent201,
  type TransactionEventType,
  type TriggerReason,
  type ChargingState,
  type IdTokenTypeStr,
} from '../v201/outgoing'

export interface CostDetails {
  /** Total energy cost */
  totalEnergyCost?: number
  /** Total time cost */
  totalTimeCost?: number
  /** Total fixed cost */
  totalFixedCost?: number
  /** Total reservation cost */
  totalReservationCost?: number
  /** Currency code (ISO 4217) */
  currency?: string
}

export type PreconditioningStatus =
  | 'Ready'
  | 'NotReady'
  | 'Preconditioning'
  | 'Unknown'

/**
 * v2.1 TransactionEvent with optional costDetails and preconditioningStatus.
 */
export function buildTransactionEvent(
  eventType: TransactionEventType,
  triggerReason: TriggerReason,
  seqNo: number,
  transactionId: string,
  options?: {
    evseId?: number
    connectorId?: number
    chargingState?: ChargingState
    stoppedReason?: string
    remoteStartId?: number
    idTag?: string
    idTokenType?: IdTokenTypeStr
    meterValues?: Array<Record<string, unknown>>
    offline?: boolean
    costDetails?: CostDetails
    preconditioningStatus?: PreconditioningStatus
  },
): Record<string, unknown> {
  // Build the base v2.0.1 TransactionEvent
  const result = buildTransactionEvent201(
    eventType,
    triggerReason,
    seqNo,
    transactionId,
    options,
  )

  // Add v2.1-specific fields
  if (options?.costDetails) {
    result.costDetails = options.costDetails
  }
  if (options?.preconditioningStatus) {
    result.preconditioningStatus = options.preconditioningStatus
  }

  return result
}

// -- NotifyEVChargingNeeds (ISO 15118-20) -----------------------------------

export function buildNotifyEVChargingNeeds(
  evseId: number,
  chargingNeeds: {
    requestedEnergyTransfer: string
    departureTime?: string
    acChargingParameters?: Record<string, unknown>
    dcChargingParameters?: Record<string, unknown>
  },
): Record<string, unknown> {
  return {
    evseId,
    chargingNeeds,
  }
}

// -- NotifyEVChargingSchedule (ISO 15118-20) --------------------------------

export function buildNotifyEVChargingSchedule(
  evseId: number,
  timeBase: string,
  chargingSchedule: Record<string, unknown>,
): Record<string, unknown> {
  return {
    timeBase,
    evseId,
    chargingSchedule,
  }
}

// -- NotifyPriorityCharging -------------------------------------------------

export function buildNotifyPriorityCharging(
  transactionId: string,
  activated: boolean,
): Record<string, unknown> {
  return {
    transactionId,
    activated,
  }
}

// -- BatterySwap ------------------------------------------------------------

export function buildBatterySwap(
  evseId: number,
  oldBatteryId?: string,
  newBatteryId?: string,
): Record<string, unknown> {
  return {
    eventType: 'BatterySwap',
    timestamp: new Date().toISOString(),
    evseId,
    ...(oldBatteryId ? { oldBatteryId } : {}),
    ...(newBatteryId ? { newBatteryId } : {}),
  }
}

// -- NotifyAllowedEnergyTransfer --------------------------------------------

export function buildNotifyAllowedEnergyTransfer(
  allowedEnergyTransfer: string[],
): Record<string, unknown> {
  return { allowedEnergyTransfer }
}

// -- CostUpdated ------------------------------------------------------------

export function buildCostUpdated(
  transactionId: string,
  totalCost: number,
  currency: string,
): Record<string, unknown> {
  return { transactionId, totalCost, currency }
}
