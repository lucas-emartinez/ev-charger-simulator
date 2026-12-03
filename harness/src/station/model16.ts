/**
 * State of one simulated OCPP 1.6 Charge Point. Pure data + pure helpers, like model.ts for
 * 2.0.1, but with the 1.6 shape: connectors numbered from 1 (connector 0 = the whole Charge
 * Point), integer transactionIds assigned by the Central System, configuration keys instead of a
 * device model, idTag strings instead of IdToken objects.
 */
import type { InstalledCertificate, StationIdentity } from './model.ts'

/** ChargePointStatus of OCPP 1.6 (StatusNotification.req). */
export type ChargePointStatus = 'Available' | 'Preparing' | 'Charging' | 'SuspendedEVSE' | 'SuspendedEV' | 'Finishing' | 'Reserved' | 'Unavailable' | 'Faulted'

export interface Connector16 {
  id: number
  status: ChargePointStatus
  /** Operational state requested through ChangeAvailability. */
  operative: boolean
  /** Transaction ongoing on this connector (Central System transactionId). */
  transactionId?: number
}

export interface Transaction16 {
  transactionId: number
  connectorId: number
  idTag: string
  meterStartWh: number
  startedAt: string
  reservationId?: number
  ended: boolean
}

export interface ConfigurationKey16 {
  key: string
  value?: string
  readonly: boolean
  /** Write-only keys (AuthorizationKey) are never reported by GetConfiguration. */
  writeOnly?: boolean
  kind: 'boolean' | 'integer' | 'string' | 'csl'
}

export interface Reservation16 {
  reservationId: number
  connectorId: number
  idTag: string
  parentIdTag?: string
  expiryDate: string
}

export interface StationModel16 {
  identity: StationIdentity
  connectors: Connector16[]
  /** Availability of the Charge Point as a whole (connector 0). */
  operative: boolean
  configuration: ConfigurationKey16[]
  transactions: Map<number, Transaction16>
  /** Monotonic energy register per connector, Wh. */
  meterWh: Map<number, number>
  localList: { version: number; entries: Map<string, Record<string, unknown>> }
  authCache: Map<string, Record<string, unknown>>
  reservations: Map<number, Reservation16>
  chargingProfiles: Array<{ connectorId: number; profile: Record<string, unknown> }>
  certificates: InstalledCertificate[]
  bootAccepted: boolean
  heartbeatIntervalS: number
  /** RemoteStartTransaction accepted and not yet followed by a StartTransaction. */
  pendingRemoteStart?: { connectorId?: number; idTag: string; chargingProfile?: Record<string, unknown> }
  /** ChangeAvailability answered Scheduled, applied when the connector's transaction ends. */
  scheduledAvailability: Array<{ connectorId: number; operative: boolean }>
}

export interface StationOptions16 {
  id: string
  vendorName?: string
  model?: string
  serialNumber?: string
  firmwareVersion?: string
  /** Number of connectors (1.6 has no EVSE level). Default 1. */
  connectors?: number
}

const key = (name: string, value: string | undefined, kind: ConfigurationKey16['kind'], readonly = false, writeOnly = false): ConfigurationKey16 => ({
  key: name,
  value,
  readonly,
  kind,
  ...(writeOnly ? { writeOnly } : {}),
})

/**
 * Configuration keys of OCPP 1.6 chapter 9: every Core key, the keys of the other feature
 * profiles the station supports, and the Security Whitepaper keys.
 */
export function defaultConfiguration16(connectors: number): ConfigurationKey16[] {
  return [
    key('AllowOfflineTxForUnknownId', 'false', 'boolean'),
    key('AuthorizationCacheEnabled', 'true', 'boolean'),
    key('AuthorizeRemoteTxRequests', 'true', 'boolean'),
    key('ClockAlignedDataInterval', '0', 'integer'),
    key('ConnectionTimeOut', '60', 'integer'),
    key('ConnectorPhaseRotation', 'NotApplicable', 'csl'),
    key('GetConfigurationMaxKeys', '50', 'integer', true),
    key('HeartbeatInterval', '300', 'integer'),
    key('LocalAuthorizeOffline', 'true', 'boolean'),
    key('LocalPreAuthorize', 'false', 'boolean'),
    key('MeterValuesAlignedData', 'Energy.Active.Import.Register', 'csl'),
    key('MeterValuesSampledData', 'Energy.Active.Import.Register', 'csl'),
    key('MeterValueSampleInterval', '60', 'integer'),
    key('NumberOfConnectors', String(connectors), 'integer', true),
    key('ResetRetries', '3', 'integer'),
    key('StopTransactionOnEVSideDisconnect', 'true', 'boolean'),
    key('StopTransactionOnInvalidId', 'true', 'boolean'),
    key('StopTxnAlignedData', '', 'csl'),
    key('StopTxnSampledData', '', 'csl'),
    key('SupportedFeatureProfiles', 'Core,FirmwareManagement,LocalAuthListManagement,Reservation,SmartCharging,RemoteTrigger', 'csl', true),
    key('TransactionMessageAttempts', '3', 'integer'),
    key('TransactionMessageRetryInterval', '60', 'integer'),
    key('UnlockConnectorOnEVSideDisconnect', 'true', 'boolean'),
    key('WebSocketPingInterval', '0', 'integer'),
    key('LocalAuthListEnabled', 'true', 'boolean'),
    key('LocalAuthListMaxLength', '100', 'integer', true),
    key('SendLocalListMaxLength', '100', 'integer', true),
    key('ReserveConnectorZeroSupported', 'true', 'boolean', true),
    key('ChargeProfileMaxStackLevel', '10', 'integer', true),
    key('ChargingScheduleAllowedChargingRateUnit', 'Current,Power', 'csl', true),
    key('ChargingScheduleMaxPeriods', '24', 'integer', true),
    key('MaxChargingProfilesInstalled', '10', 'integer', true),
    key('AuthorizationKey', undefined, 'string', false, true),
    key('CpoName', '', 'string'),
    key('SecurityProfile', '2', 'integer'),
    key('CertificateStoreMaxLength', '10', 'integer', true),
    key('AdditionalRootCertificateCheck', 'false', 'boolean', true),
  ]
}

export function createStationModel16(options: StationOptions16): StationModel16 {
  const count = options.connectors ?? 1
  const connectors: Connector16[] = Array.from({ length: count }, (_, index) => ({ id: index + 1, status: 'Available', operative: true }))
  return {
    identity: {
      id: options.id,
      vendorName: options.vendorName ?? 'OCPP Harness',
      model: options.model ?? 'HX-16',
      serialNumber: options.serialNumber ?? `SN-${options.id}`.slice(0, 25),
      firmwareVersion: options.firmwareVersion ?? '1.0.0',
    },
    connectors,
    operative: true,
    configuration: defaultConfiguration16(count),
    transactions: new Map(),
    meterWh: new Map(connectors.map((connector) => [connector.id, 0])),
    localList: { version: 0, entries: new Map() },
    authCache: new Map(),
    reservations: new Map(),
    chargingProfiles: [],
    certificates: [],
    bootAccepted: false,
    heartbeatIntervalS: 300,
    scheduledAvailability: [],
  }
}

export function findConnector16(model: StationModel16, connectorId: number): Connector16 | undefined {
  return model.connectors.find((connector) => connector.id === connectorId)
}

export function ongoingTransaction16(model: StationModel16, connectorId?: number): Transaction16 | undefined {
  return [...model.transactions.values()].find((transaction) => !transaction.ended && (connectorId === undefined || transaction.connectorId === connectorId))
}

export function getConfiguration16(model: StationModel16, name: string): string | undefined {
  return model.configuration.find((entry) => entry.key === name)?.value
}

/** The status a connector reports at boot / on trigger: what it is doing, or its availability. */
export function reportedStatus16(model: StationModel16, connectorId: number): ChargePointStatus {
  if (connectorId === 0) return model.operative ? 'Available' : 'Unavailable'
  const connector = findConnector16(model, connectorId)
  if (!connector) return 'Unavailable'
  if (connector.transactionId !== undefined || connector.status === 'Faulted' || connector.status === 'Reserved') return connector.status
  if (['Preparing', 'Finishing', 'SuspendedEV', 'SuspendedEVSE', 'Charging'].includes(connector.status)) return connector.status
  return model.operative && connector.operative ? 'Available' : 'Unavailable'
}

/** Applies ChangeAvailability requests answered Scheduled once no transaction is left on their connector. */
export function applyScheduledAvailability16(model: StationModel16): void {
  model.scheduledAvailability = model.scheduledAvailability.filter((entry) => {
    const targets = entry.connectorId === 0 ? model.connectors : model.connectors.filter((c) => c.id === entry.connectorId)
    if (targets.some((connector) => connector.transactionId !== undefined)) return true
    if (entry.connectorId === 0) model.operative = entry.operative
    for (const connector of targets) connector.operative = entry.operative
    return false
  })
}
