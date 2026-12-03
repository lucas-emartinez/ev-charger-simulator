// ---------------------------------------------------------------------------
// OCPP 2.0.1 Outgoing Messages (CS -> CSMS)
// ---------------------------------------------------------------------------
// Field names match the Rust backend's serde(rename_all = "camelCase").
// Key differences from v1.6:
//  - BootNotification uses { chargingStation, reason }
//  - StatusNotification uses connectorStatus (5 values only)
//  - Start/Stop are replaced by TransactionEvent
//  - MeterValues uses numeric value + unitOfMeasure object
//  - Authorize uses { idToken: { idToken, type } }
// ---------------------------------------------------------------------------

import type { ChargerConfig } from '@/types/charger'
import type { EvseMetrics } from '@/types/evse'

// -- BootNotification -------------------------------------------------------

export function buildBootNotification(
  config: ChargerConfig,
): Record<string, unknown> {
  const chargingStation: Record<string, unknown> = {
    vendorName: config.vendor,
    model: config.model,
    serialNumber: config.serialNumber,
    firmwareVersion: config.firmwareVersion,
  }

  // Add modem info only when present
  if (config.iccid || config.imsi) {
    chargingStation.modem = {
      ...(config.iccid ? { iccid: config.iccid } : {}),
      ...(config.imsi ? { imsi: config.imsi } : {}),
    }
  }

  return {
    chargingStation,
    reason: 'PowerUp',
  }
}

// -- Heartbeat --------------------------------------------------------------

export function buildHeartbeat(): Record<string, unknown> {
  return {}
}

// -- StatusNotification -----------------------------------------------------
// v2.0.1 connectorStatus: Available | Occupied | Reserved | Unavailable | Faulted

const STATUS_MAP_201: Record<string, string> = {
  Available: 'Available',
  Preparing: 'Occupied',
  Charging: 'Occupied',
  SuspendedEVSE: 'Occupied',
  SuspendedEV: 'Occupied',
  Finishing: 'Occupied',
  Reserved: 'Reserved',
  Unavailable: 'Unavailable',
  Faulted: 'Faulted',
  Occupied: 'Occupied',
}

export function buildStatusNotification(
  evseId: number,
  connectorId: number,
  status: string,
): Record<string, unknown> {
  return {
    timestamp: new Date().toISOString(),
    connectorStatus: STATUS_MAP_201[status] ?? status,
    evseId,
    connectorId,
  }
}

// -- Authorize --------------------------------------------------------------

export type IdTokenTypeStr =
  | 'ISO14443'
  | 'ISO15693'
  | 'KeyCode'
  | 'Local'
  | 'MacAddress'
  | 'NoAuthorization'
  | 'Central'

export function buildAuthorize(
  idTag: string,
  tokenType: IdTokenTypeStr = 'ISO14443',
): Record<string, unknown> {
  return {
    idToken: {
      idToken: idTag,
      type: tokenType,
    },
  }
}

// -- TransactionEvent (replaces StartTransaction / StopTransaction) ---------

export type TransactionEventType = 'Started' | 'Updated' | 'Ended'

export type TriggerReason =
  | 'Authorized'
  | 'CablePluggedIn'
  | 'ChargingRateChanged'
  | 'ChargingStateChanged'
  | 'Deauthorized'
  | 'EnergyLimitReached'
  | 'EVCommunicationLost'
  | 'EVConnectTimeout'
  | 'MeterValueClock'
  | 'MeterValuePeriodic'
  | 'TimeLimitReached'
  | 'Trigger'
  | 'UnlockCommand'
  | 'StopAuthorized'
  | 'EVDeparted'
  | 'EVDetected'
  | 'RemoteStart'
  | 'RemoteStop'
  | 'AbnormalCondition'
  | 'SignedDataReceived'
  | 'ResetCommand'

export type ChargingState =
  | 'Charging'
  | 'EVConnected'
  | 'SuspendedEV'
  | 'SuspendedEVSE'
  | 'Idle'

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
  },
): Record<string, unknown> {
  const transactionInfo: Record<string, unknown> = {
    transactionId,
  }

  if (options?.chargingState) {
    transactionInfo.chargingState = options.chargingState
  }
  if (options?.stoppedReason) {
    transactionInfo.stoppedReason = options.stoppedReason
  }
  if (options?.remoteStartId !== undefined) {
    transactionInfo.remoteStartId = options.remoteStartId
  }

  const result: Record<string, unknown> = {
    eventType,
    timestamp: new Date().toISOString(),
    triggerReason,
    seqNo,
    transactionInfo,
  }

  if (options?.evseId !== undefined) {
    result.evse = {
      id: options.evseId,
      ...(options.connectorId !== undefined
        ? { connectorId: options.connectorId }
        : {}),
    }
  }

  if (options?.idTag) {
    result.idToken = {
      idToken: options.idTag,
      type: options.idTokenType ?? 'ISO14443',
    }
  }

  if (options?.meterValues && options.meterValues.length > 0) {
    result.meterValue = options.meterValues
  }

  if (options?.offline !== undefined) {
    result.offline = options.offline
  }

  return result
}

// -- MeterValues ------------------------------------------------------------

export function buildMeterValues(
  evseId: number,
  metrics: EvseMetrics,
): Record<string, unknown> {
  const timestamp = new Date().toISOString()

  // v2.0.1 SampledValue.value is a number, unitOfMeasure is an object
  const sampledValue: Array<Record<string, unknown>> = [
    {
      value: Math.round(metrics.energyWh),
      measurand: 'Energy.Active.Import.Register',
      location: 'Outlet',
      unitOfMeasure: { unit: 'Wh' },
    },
    {
      value: parseFloat((metrics.powerKw * 1000).toFixed(2)),
      measurand: 'Power.Active.Import',
      location: 'Outlet',
      unitOfMeasure: { unit: 'W' },
    },
    {
      value: parseFloat(metrics.soc.toFixed(1)),
      measurand: 'SoC',
      unitOfMeasure: { unit: 'Percent' },
    },
    {
      value: parseFloat(metrics.voltage.toFixed(1)),
      measurand: 'Voltage',
      location: 'Outlet',
      unitOfMeasure: { unit: 'V' },
    },
    {
      value: parseFloat(metrics.current.toFixed(2)),
      measurand: 'Current.Import',
      location: 'Outlet',
      unitOfMeasure: { unit: 'A' },
    },
    {
      value: parseFloat(metrics.temperature.toFixed(1)),
      measurand: 'Temperature',
      location: 'Body',
      unitOfMeasure: { unit: 'Celsius' },
    },
  ]

  return {
    evseId,
    meterValue: [{ timestamp, sampledValue }],
  }
}

/**
 * Build a standalone meterValue array for embedding inside TransactionEvent.
 */
export function buildMeterValueArray(
  metrics: EvseMetrics,
): Array<Record<string, unknown>> {
  const timestamp = new Date().toISOString()
  return [
    {
      timestamp,
      sampledValue: [
        {
          value: Math.round(metrics.energyWh),
          measurand: 'Energy.Active.Import.Register',
          unitOfMeasure: { unit: 'Wh' },
        },
        {
          value: parseFloat((metrics.powerKw * 1000).toFixed(2)),
          measurand: 'Power.Active.Import',
          unitOfMeasure: { unit: 'W' },
        },
        {
          value: parseFloat(metrics.soc.toFixed(1)),
          measurand: 'SoC',
          unitOfMeasure: { unit: 'Percent' },
        },
      ],
    },
  ]
}

// -- DataTransfer -----------------------------------------------------------

export function buildDataTransfer(
  vendorId: string,
  messageId?: string,
  data?: string,
): Record<string, unknown> {
  return {
    vendorId,
    ...(messageId ? { messageId } : {}),
    ...(data ? { data } : {}),
  }
}

// -- NotifyReport -----------------------------------------------------------

export function buildNotifyReport(
  requestId: number,
  seqNo: number,
  reportData: Array<Record<string, unknown>>,
  tbc: boolean = false,
): Record<string, unknown> {
  return {
    requestId,
    generatedAt: new Date().toISOString(),
    seqNo,
    tbc,
    reportData,
  }
}

// -- SecurityEventNotification ----------------------------------------------

export function buildSecurityEventNotification(
  type: string,
  techInfo?: string,
): Record<string, unknown> {
  return {
    type,
    timestamp: new Date().toISOString(),
    ...(techInfo ? { techInfo } : {}),
  }
}
