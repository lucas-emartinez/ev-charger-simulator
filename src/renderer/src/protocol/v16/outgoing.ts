// ---------------------------------------------------------------------------
// OCPP 1.6 Outgoing Messages (CP -> CSMS)
// ---------------------------------------------------------------------------
// Every function returns a plain object whose keys match the camelCase
// field names expected by the Rust backend's serde deserialization
// (#[serde(rename_all = "camelCase")]).
// ---------------------------------------------------------------------------

import type { ChargerConfig } from '@/types/charger'
import type { EvseMetrics } from '@/types/evse'

// -- BootNotification -------------------------------------------------------

/** Maximum lengths of the BootNotification.req strings (OCPP 1.6 CiString20/25/50 types). */
const BOOT_LIMITS = {
  chargePointVendor: 20,
  chargePointModel: 20,
  chargeBoxSerialNumber: 25,
  chargePointSerialNumber: 25,
  firmwareVersion: 50,
  meterType: 25,
  meterSerialNumber: 25,
  iccid: 20,
  imsi: 20,
} as const

export function buildBootNotification(
  config: ChargerConfig,
): Record<string, unknown> {
  const clip = (field: keyof typeof BOOT_LIMITS, value: string) =>
    value.slice(0, BOOT_LIMITS[field])
  const optional = (field: keyof typeof BOOT_LIMITS, value?: string) =>
    value ? { [field]: clip(field, value) } : {}

  return {
    chargePointVendor: clip('chargePointVendor', config.vendor),
    chargePointModel: clip('chargePointModel', config.model),
    // The charge box serial doubles as the charger identity only when it fits: a CSMS-issued
    // identity is often longer than 25 characters, and cutting it would report a serial that
    // matches nothing. The field is optional, so a long identity is left out instead.
    ...(config.chargePointId.length <= BOOT_LIMITS.chargeBoxSerialNumber
      ? optional('chargeBoxSerialNumber', config.chargePointId)
      : {}),
    ...optional('chargePointSerialNumber', config.serialNumber),
    ...optional('firmwareVersion', config.firmwareVersion),
    ...optional('meterType', config.meterType),
    ...optional('meterSerialNumber', config.meterSerialNumber),
    ...optional('iccid', config.iccid),
    ...optional('imsi', config.imsi),
  }
}

// -- Heartbeat --------------------------------------------------------------

export function buildHeartbeat(): Record<string, unknown> {
  return {}
}

// -- StatusNotification -----------------------------------------------------

export function buildStatusNotification(
  connectorId: number,
  status: string,
  errorCode: string = 'NoError',
  info?: string,
  vendorErrorCode?: string,
): Record<string, unknown> {
  return {
    connectorId,
    errorCode,
    status,
    timestamp: new Date().toISOString(),
    ...(info ? { info } : {}),
    ...(vendorErrorCode ? { vendorErrorCode } : {}),
  }
}

// -- Authorize --------------------------------------------------------------

export function buildAuthorize(idTag: string): Record<string, unknown> {
  return { idTag }
}

// -- StartTransaction -------------------------------------------------------

export function buildStartTransaction(
  connectorId: number,
  idTag: string,
  meterStart: number,
  reservationId?: number,
): Record<string, unknown> {
  return {
    connectorId,
    idTag,
    meterStart,
    timestamp: new Date().toISOString(),
    ...(reservationId !== undefined ? { reservationId } : {}),
  }
}

// -- StopTransaction --------------------------------------------------------

export function buildStopTransaction(
  transactionId: number,
  meterStop: number,
  reason: string,
  idTag?: string,
  transactionData?: Array<{
    timestamp: string
    sampledValue: Array<Record<string, unknown>>
  }>,
): Record<string, unknown> {
  return {
    transactionId,
    meterStop,
    timestamp: new Date().toISOString(),
    reason,
    ...(idTag ? { idTag } : {}),
    ...(transactionData ? { transactionData } : {}),
  }
}

// -- MeterValues ------------------------------------------------------------

export function buildMeterValues(
  connectorId: number,
  metrics: EvseMetrics,
  transactionId?: number,
): Record<string, unknown> {
  const timestamp = new Date().toISOString()

  // v1.6 SampledValue.value is always a string
  const sampledValue: Array<Record<string, unknown>> = [
    {
      value: String(Math.round(metrics.energyWh)),
      measurand: 'Energy.Active.Import.Register',
      unit: 'Wh',
      location: 'Outlet',
      context: 'Sample.Periodic',
    },
    {
      value: (metrics.powerKw * 1000).toFixed(2), // W as string
      measurand: 'Power.Active.Import',
      unit: 'W',
      location: 'Outlet',
      context: 'Sample.Periodic',
    },
    {
      value: metrics.soc.toFixed(1),
      measurand: 'SoC',
      unit: 'Percent',
      context: 'Sample.Periodic',
    },
    {
      value: metrics.voltage.toFixed(1),
      measurand: 'Voltage',
      unit: 'V',
      location: 'Outlet',
      context: 'Sample.Periodic',
    },
    {
      value: metrics.current.toFixed(2),
      measurand: 'Current.Import',
      unit: 'A',
      location: 'Outlet',
      context: 'Sample.Periodic',
    },
    {
      value: metrics.temperature.toFixed(1),
      measurand: 'Temperature',
      unit: 'Celsius',
      location: 'Body',
      context: 'Sample.Periodic',
    },
  ]

  return {
    connectorId,
    ...(transactionId !== undefined ? { transactionId } : {}),
    meterValue: [{ timestamp, sampledValue }],
  }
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

// -- DiagnosticsStatusNotification ------------------------------------------

export function buildDiagnosticsStatusNotification(
  status: string,
): Record<string, unknown> {
  return { status }
}

// -- FirmwareStatusNotification ---------------------------------------------

export function buildFirmwareStatusNotification(
  status: string,
): Record<string, unknown> {
  return { status }
}
