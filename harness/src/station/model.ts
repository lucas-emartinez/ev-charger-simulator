/**
 * State of one simulated OCPP 2.x charging station. Pure data + pure helpers: no sockets,
 * no timers, no UI. The Electron simulator can adopt this model unchanged.
 */

export type ConnectorStatus = 'Available' | 'Occupied' | 'Reserved' | 'Unavailable' | 'Faulted'
export type ChargingState = 'Charging' | 'EVConnected' | 'SuspendedEV' | 'SuspendedEVSE' | 'Idle'
export type AttributeType = 'Actual' | 'Target' | 'MinSet' | 'MaxSet'
export type Mutability = 'ReadOnly' | 'WriteOnly' | 'ReadWrite'
export type DataType =
  | 'string'
  | 'decimal'
  | 'integer'
  | 'dateTime'
  | 'boolean'
  | 'OptionList'
  | 'SequenceList'
  | 'MemberList'

export interface ConnectorState {
  id: number
  type: string
  status: ConnectorStatus
  /** Operational state requested through ChangeAvailability. */
  operative: boolean
}

export interface EvseState {
  id: number
  operative: boolean
  connectors: ConnectorState[]
  transactionId?: string
}

export interface VariableAttribute {
  type: AttributeType
  value?: string
  mutability: Mutability
  persistent?: boolean
  constant?: boolean
}

export interface DeviceModelVariable {
  component: { name: string; instance?: string; evse?: { id: number; connectorId?: number } }
  variable: { name: string; instance?: string }
  attributes: VariableAttribute[]
  characteristics: {
    dataType: DataType
    supportsMonitoring: boolean
    unit?: string
    minLimit?: number
    maxLimit?: number
    valuesList?: string
  }
  /** SetVariables on this variable answers RebootRequired instead of Accepted. */
  rebootRequired?: boolean
}

export interface IdToken {
  idToken: string
  type: string
  additionalInfo?: Array<{ additionalIdToken: string; type: string }>
}

export interface Transaction {
  id: string
  evseId: number
  connectorId: number
  seqNo: number
  chargingState: ChargingState
  idToken?: IdToken
  remoteStartId?: number
  started: boolean
  ended: boolean
  meterStartWh: number
  meterWh: number
  startedAt: string
}

export interface ChargingProfile {
  id: number
  stackLevel: number
  chargingProfilePurpose: string
  chargingProfileKind: string
  transactionId?: string
  chargingSchedule: Array<Record<string, unknown>>
  [key: string]: unknown
}

export interface InstalledProfile {
  evseId: number
  source: 'CSO' | 'EMS' | 'SO' | 'Other'
  profile: ChargingProfile
}

export interface Reservation {
  id: number
  evseId?: number
  idToken: IdToken
  groupIdToken?: IdToken
  expiryDateTime: string
  connectorType?: string
}

export interface InstalledCertificate {
  certificateType: string
  pem: string
  hashData: { hashAlgorithm: string; issuerNameHash: string; issuerKeyHash: string; serialNumber: string }
}

export interface VariableMonitor {
  id: number
  component: DeviceModelVariable['component']
  variable: DeviceModelVariable['variable']
  type: string
  value: number
  severity: number
  transaction: boolean
}

export interface QueuedMessage {
  action: string
  payload: Record<string, unknown>
}

export interface StationIdentity {
  /** ChargingStationIdentity: last URL path segment and Basic auth username. */
  id: string
  vendorName: string
  model: string
  serialNumber: string
  firmwareVersion: string
}

export interface StationModel {
  identity: StationIdentity
  evses: EvseState[]
  /** ChargingStation-level operational state. */
  operative: boolean
  variables: DeviceModelVariable[]
  transactions: Map<string, Transaction>
  /** Messages produced while offline, delivered in order after reconnecting (E12/E13). */
  offlineQueue: QueuedMessage[]
  localList: { version: number; entries: Map<string, { idToken: IdToken; idTokenInfo?: Record<string, unknown> }> }
  authCache: Map<string, Record<string, unknown>>
  chargingProfiles: InstalledProfile[]
  reservations: Map<number, Reservation>
  firmware: { status: string; requestId?: number }
  log: { status: string; requestId?: number }
  publishFirmware: { status: string; requestId?: number; checksum?: string }
  certificates: InstalledCertificate[]
  displayMessages: Map<number, Record<string, unknown>>
  monitors: Map<number, VariableMonitor>
  monitoring: { base: string; severityLevel: number; nextMonitorId: number }
  networkProfiles: Map<number, Record<string, unknown>>
  bootAccepted: boolean
  heartbeatIntervalS: number
  /** Monotonic energy register per EVSE, Wh. */
  meterWh: Map<number, number>
  nextTransactionNumber: number
  /** ChangeAvailability requests answered Scheduled, applied when the transaction ends. */
  scheduledAvailability: Array<{ evseId?: number; connectorId?: number; operative: boolean }>
  /** RequestStartTransaction accepted before any transaction exists on the EVSE (F02). */
  pendingRemoteStart?: { evseId: number; remoteStartId: number; idToken: IdToken }
}

export interface StationOptions {
  id: string
  vendorName?: string
  model?: string
  serialNumber?: string
  firmwareVersion?: string
  /** Number of EVSEs, each with `connectorsPerEvse` connectors. Default 1 x 1. */
  evses?: number
  connectorsPerEvse?: number
  connectorType?: string
}

function variable(
  component: string,
  name: string,
  value: string | undefined,
  dataType: DataType,
  mutability: Mutability = 'ReadWrite',
  extra: Partial<DeviceModelVariable['characteristics']> & {
    evse?: { id: number; connectorId?: number }
    instance?: string
    rebootRequired?: boolean
  } = {},
): DeviceModelVariable {
  const { evse, instance, rebootRequired, ...characteristics } = extra
  return {
    component: { name: component, ...(evse ? { evse } : {}) },
    variable: { name, ...(instance ? { instance } : {}) },
    attributes: [{ type: 'Actual', value, mutability, persistent: true, constant: false }],
    characteristics: { dataType, supportsMonitoring: dataType === 'decimal' || dataType === 'integer', ...characteristics },
    ...(rebootRequired ? { rebootRequired } : {}),
  }
}

/**
 * Device model of a station that implements every "required" controller variable of
 * OCPP 2.0.1 Part 2 (Referenced Components and Variables) plus the optional ones the Part 6
 * CSMS test cases read or write. Values follow the Part 6 "General pre conditions" for CSMS
 * test cases (TxStartPoint = EVConnected,Authorized; TxStopPoint = EVConnected; AuthEnabled =
 * true; AuthorizeRemoteStart = false; ...).
 */
export function defaultDeviceModel(options: StationOptions, evses: EvseState[]): DeviceModelVariable[] {
  const list: DeviceModelVariable[] = [
    // AlignedDataCtrlr
    variable('AlignedDataCtrlr', 'Enabled', 'true', 'boolean'),
    variable('AlignedDataCtrlr', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('AlignedDataCtrlr', 'Measurands', 'Energy.Active.Import.Register', 'MemberList', 'ReadWrite', {
      valuesList: 'Energy.Active.Import.Register,Power.Active.Import,Current.Import,Voltage,SoC',
    }),
    variable('AlignedDataCtrlr', 'Interval', '900', 'integer', 'ReadWrite', { unit: 's' }),
    variable('AlignedDataCtrlr', 'SendDuringIdle', 'false', 'boolean'),
    variable('AlignedDataCtrlr', 'SignReadings', 'false', 'boolean'),
    variable('AlignedDataCtrlr', 'TxEndedMeasurands', 'Energy.Active.Import.Register', 'MemberList'),
    variable('AlignedDataCtrlr', 'TxEndedInterval', '0', 'integer', 'ReadWrite', { unit: 's' }),
    // AuthCtrlr
    variable('AuthCtrlr', 'Enabled', 'true', 'boolean'),
    variable('AuthCtrlr', 'AuthorizeRemoteStart', 'false', 'boolean'),
    variable('AuthCtrlr', 'LocalAuthorizeOffline', 'true', 'boolean'),
    variable('AuthCtrlr', 'LocalPreAuthorize', 'false', 'boolean'),
    variable('AuthCtrlr', 'OfflineTxForUnknownIdEnabled', 'false', 'boolean'),
    variable('AuthCtrlr', 'DisableRemoteAuthorization', 'false', 'boolean'),
    variable('AuthCtrlr', 'MasterPassGroupId', '', 'string'),
    variable('AuthCtrlr', 'AdditionalInfoItemsPerMessage', '10', 'integer', 'ReadOnly'),
    // AuthCacheCtrlr
    variable('AuthCacheCtrlr', 'Enabled', 'true', 'boolean'),
    variable('AuthCacheCtrlr', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('AuthCacheCtrlr', 'LifeTime', '86400', 'integer', 'ReadWrite', { unit: 's' }),
    variable('AuthCacheCtrlr', 'Policy', 'LRU', 'OptionList', 'ReadWrite', { valuesList: 'LRU,LFU,FIFO,CUSTOM' }),
    variable('AuthCacheCtrlr', 'Storage', '0', 'integer', 'ReadOnly', { maxLimit: 1048576 }),
    // ClockCtrlr
    variable('ClockCtrlr', 'DateTime', new Date().toISOString(), 'dateTime', 'ReadOnly'),
    variable('ClockCtrlr', 'TimeSource', 'Heartbeat', 'SequenceList', 'ReadWrite', {
      valuesList: 'Heartbeat,NTP,GPS,RealTimeClock,MobileNetwork,RadioTimeTransmitter',
    }),
    variable('ClockCtrlr', 'TimeZone', 'UTC', 'string'),
    variable('ClockCtrlr', 'NtpServerUri', '', 'string'),
    // DeviceDataCtrlr
    variable('DeviceDataCtrlr', 'ItemsPerMessage', '4', 'integer', 'ReadOnly', { instance: 'GetReport' }),
    variable('DeviceDataCtrlr', 'ItemsPerMessage', '4', 'integer', 'ReadOnly', { instance: 'GetVariables' }),
    variable('DeviceDataCtrlr', 'ItemsPerMessage', '4', 'integer', 'ReadOnly', { instance: 'SetVariables' }),
    variable('DeviceDataCtrlr', 'BytesPerMessage', '65536', 'integer', 'ReadOnly', { instance: 'GetReport' }),
    variable('DeviceDataCtrlr', 'BytesPerMessage', '65536', 'integer', 'ReadOnly', { instance: 'GetVariables' }),
    variable('DeviceDataCtrlr', 'BytesPerMessage', '65536', 'integer', 'ReadOnly', { instance: 'SetVariables' }),
    variable('DeviceDataCtrlr', 'ValueSize', '2500', 'integer', 'ReadOnly'),
    variable('DeviceDataCtrlr', 'ReportingValueSize', '2500', 'integer', 'ReadOnly'),
    variable('DeviceDataCtrlr', 'ConfigurationValueSize', '1000', 'integer', 'ReadOnly'),
    // DisplayMessageCtrlr
    variable('DisplayMessageCtrlr', 'Enabled', 'true', 'boolean'),
    variable('DisplayMessageCtrlr', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('DisplayMessageCtrlr', 'DisplayMessages', '0', 'integer', 'ReadOnly', { maxLimit: 16 }),
    variable('DisplayMessageCtrlr', 'SupportedFormats', 'ASCII,HTML,URI,UTF8', 'MemberList', 'ReadOnly'),
    variable('DisplayMessageCtrlr', 'SupportedPriorities', 'AlwaysFront,InFront,NormalCycle', 'MemberList', 'ReadOnly'),
    // LocalAuthListCtrlr
    variable('LocalAuthListCtrlr', 'Enabled', 'true', 'boolean'),
    variable('LocalAuthListCtrlr', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('LocalAuthListCtrlr', 'Entries', '0', 'integer', 'ReadOnly', { maxLimit: 1000 }),
    variable('LocalAuthListCtrlr', 'ItemsPerMessage', '500', 'integer', 'ReadOnly'),
    variable('LocalAuthListCtrlr', 'BytesPerMessage', '65536', 'integer', 'ReadOnly'),
    variable('LocalAuthListCtrlr', 'Storage', '0', 'integer', 'ReadOnly', { maxLimit: 1048576 }),
    // MonitoringCtrlr
    variable('MonitoringCtrlr', 'Enabled', 'true', 'boolean'),
    variable('MonitoringCtrlr', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('MonitoringCtrlr', 'ItemsPerMessage', '10', 'integer', 'ReadOnly', { instance: 'SetVariableMonitoring' }),
    variable('MonitoringCtrlr', 'ItemsPerMessage', '10', 'integer', 'ReadOnly', { instance: 'ClearVariableMonitoring' }),
    variable('MonitoringCtrlr', 'BytesPerMessage', '65536', 'integer', 'ReadOnly', { instance: 'SetVariableMonitoring' }),
    variable('MonitoringCtrlr', 'OfflineQueuingSeverity', '9', 'integer'),
    // OCPPCommCtrlr
    variable('OCPPCommCtrlr', 'ActiveNetworkProfile', '1', 'integer', 'ReadOnly'),
    variable('OCPPCommCtrlr', 'FileTransferProtocols', 'HTTPS,HTTP,FTP,FTPS,SFTP', 'MemberList', 'ReadOnly'),
    variable('OCPPCommCtrlr', 'HeartbeatInterval', '300', 'integer', 'ReadWrite', { unit: 's' }),
    variable('OCPPCommCtrlr', 'MessageTimeout', '30', 'integer', 'ReadWrite', { unit: 's', instance: 'Default' }),
    variable('OCPPCommCtrlr', 'MessageAttempts', '3', 'integer', 'ReadWrite', { instance: 'TransactionEvent' }),
    variable('OCPPCommCtrlr', 'MessageAttemptInterval', '10', 'integer', 'ReadWrite', { unit: 's', instance: 'TransactionEvent' }),
    variable('OCPPCommCtrlr', 'NetworkConfigurationPriority', '1', 'SequenceList', 'ReadWrite', { valuesList: '1,2' }),
    variable('OCPPCommCtrlr', 'NetworkProfileConnectionAttempts', '3', 'integer'),
    variable('OCPPCommCtrlr', 'OfflineThreshold', '60', 'integer', 'ReadWrite', { unit: 's' }),
    variable('OCPPCommCtrlr', 'QueueAllMessages', 'false', 'boolean'),
    variable('OCPPCommCtrlr', 'ResetRetries', '2', 'integer'),
    variable('OCPPCommCtrlr', 'RetryBackOffRandomRange', '5', 'integer', 'ReadWrite', { unit: 's' }),
    variable('OCPPCommCtrlr', 'RetryBackOffRepeatTimes', '5', 'integer'),
    variable('OCPPCommCtrlr', 'RetryBackOffWaitMinimum', '3', 'integer', 'ReadWrite', { unit: 's' }),
    variable('OCPPCommCtrlr', 'UnlockOnEVSideDisconnect', 'true', 'boolean'),
    variable('OCPPCommCtrlr', 'WebSocketPingInterval', '60', 'integer', 'ReadWrite', { unit: 's' }),
    // ReservationCtrlr
    variable('ReservationCtrlr', 'Enabled', 'true', 'boolean'),
    variable('ReservationCtrlr', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('ReservationCtrlr', 'NonEvseSpecific', 'true', 'boolean', 'ReadOnly'),
    // SampledDataCtrlr
    variable('SampledDataCtrlr', 'Enabled', 'true', 'boolean'),
    variable('SampledDataCtrlr', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('SampledDataCtrlr', 'SignReadings', 'false', 'boolean'),
    variable('SampledDataCtrlr', 'TxStartedMeasurands', 'Energy.Active.Import.Register', 'MemberList'),
    variable('SampledDataCtrlr', 'TxUpdatedMeasurands', 'Energy.Active.Import.Register,Power.Active.Import', 'MemberList'),
    variable('SampledDataCtrlr', 'TxUpdatedInterval', '60', 'integer', 'ReadWrite', { unit: 's' }),
    variable('SampledDataCtrlr', 'TxEndedMeasurands', 'Energy.Active.Import.Register', 'MemberList'),
    variable('SampledDataCtrlr', 'TxEndedInterval', '0', 'integer', 'ReadWrite', { unit: 's' }),
    // SecurityCtrlr
    variable('SecurityCtrlr', 'BasicAuthPassword', undefined, 'string', 'WriteOnly', { maxLimit: 40 }),
    variable('SecurityCtrlr', 'Identity', options.id, 'string', 'ReadOnly'),
    variable('SecurityCtrlr', 'OrganizationName', options.vendorName ?? 'OCPP Harness', 'string'),
    variable('SecurityCtrlr', 'CertificateEntries', '0', 'integer', 'ReadOnly', { maxLimit: 32 }),
    variable('SecurityCtrlr', 'SecurityProfile', '2', 'integer', 'ReadOnly'),
    variable('SecurityCtrlr', 'AdditionalRootCertificateCheck', 'false', 'boolean', 'ReadOnly'),
    // SmartChargingCtrlr
    variable('SmartChargingCtrlr', 'Enabled', 'true', 'boolean'),
    variable('SmartChargingCtrlr', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('SmartChargingCtrlr', 'ACPhaseSwitchingSupported', 'false', 'boolean', 'ReadOnly'),
    variable('SmartChargingCtrlr', 'ProfileStackLevel', '10', 'integer', 'ReadOnly'),
    variable('SmartChargingCtrlr', 'RateUnit', 'A,W', 'MemberList', 'ReadOnly'),
    variable('SmartChargingCtrlr', 'PeriodsPerSchedule', '24', 'integer', 'ReadOnly'),
    variable('SmartChargingCtrlr', 'ExternalControlSignalsEnabled', 'false', 'boolean'),
    variable('SmartChargingCtrlr', 'NotifyChargingLimitWithSchedules', 'false', 'boolean'),
    variable('SmartChargingCtrlr', 'Phases3to1', 'false', 'boolean', 'ReadOnly'),
    variable('SmartChargingCtrlr', 'Entries', '0', 'integer', 'ReadOnly', { instance: 'ChargingProfiles', maxLimit: 64 }),
    variable('SmartChargingCtrlr', 'LimitChangeSignificance', '1.0', 'decimal'),
    // TariffCostCtrlr
    variable('TariffCostCtrlr', 'Enabled', 'true', 'boolean', 'ReadWrite', { instance: 'Tariff' }),
    variable('TariffCostCtrlr', 'Enabled', 'true', 'boolean', 'ReadWrite', { instance: 'Cost' }),
    variable('TariffCostCtrlr', 'Currency', 'ARS', 'string'),
    variable('TariffCostCtrlr', 'TariffFallbackMessage', '', 'string'),
    variable('TariffCostCtrlr', 'TotalCostFallbackMessage', '', 'string'),
    // TxCtrlr
    variable('TxCtrlr', 'EVConnectionTimeOut', '120', 'integer', 'ReadWrite', { unit: 's' }),
    variable('TxCtrlr', 'StopTxOnEVSideDisconnect', 'true', 'boolean'),
    variable('TxCtrlr', 'StopTxOnInvalidId', 'true', 'boolean'),
    variable('TxCtrlr', 'TxBeforeAcceptedEnabled', 'false', 'boolean'),
    variable('TxCtrlr', 'TxStartPoint', 'EVConnected,Authorized', 'MemberList', 'ReadWrite', {
      valuesList: 'ParkingBayOccupancy,EVConnected,Authorized,DataSigned,PowerPathClosed,EnergyTransfer',
    }),
    variable('TxCtrlr', 'TxStopPoint', 'EVConnected', 'MemberList', 'ReadWrite', {
      valuesList: 'ParkingBayOccupancy,EVConnected,Authorized,DataSigned,PowerPathClosed,EnergyTransfer',
    }),
    variable('TxCtrlr', 'MaxEnergyOnInvalidId', '0', 'integer', 'ReadWrite', { unit: 'Wh' }),
    // CustomizationCtrlr / FirmwareCtrlr
    variable('CustomizationCtrlr', 'CustomImplementationEnabled', 'false', 'boolean', 'ReadWrite', { instance: 'harness' }),
    variable('ChargingStation', 'AllowNewSessionsPendingFirmwareUpdate', 'false', 'boolean'),
    // ChargingStation
    variable('ChargingStation', 'Available', 'true', 'boolean', 'ReadOnly'),
    variable('ChargingStation', 'AvailabilityState', 'Available', 'OptionList', 'ReadOnly', {
      valuesList: 'Available,Occupied,Reserved,Unavailable,Faulted',
    }),
    variable('ChargingStation', 'Model', options.model ?? 'HX-1', 'string', 'ReadOnly'),
    variable('ChargingStation', 'VendorName', options.vendorName ?? 'OCPP Harness', 'string', 'ReadOnly'),
    variable('ChargingStation', 'SupplyPhases', '3', 'integer', 'ReadOnly'),
  ]
  for (const evse of evses) {
    list.push(
      variable('EVSE', 'Available', 'true', 'boolean', 'ReadOnly', { evse: { id: evse.id } }),
      variable('EVSE', 'AvailabilityState', 'Available', 'OptionList', 'ReadOnly', {
        evse: { id: evse.id },
        valuesList: 'Available,Occupied,Reserved,Unavailable,Faulted',
      }),
      {
        ...variable('EVSE', 'Power', '0', 'decimal', 'ReadOnly', { evse: { id: evse.id }, unit: 'W', maxLimit: 22000 }),
        attributes: [
          { type: 'Actual', value: '0', mutability: 'ReadOnly', persistent: false, constant: false },
          { type: 'MaxSet', value: '22000', mutability: 'ReadOnly', persistent: true, constant: true },
        ],
      },
      variable('EVSE', 'SupplyPhases', '3', 'integer', 'ReadOnly', { evse: { id: evse.id } }),
    )
    for (const connector of evse.connectors) {
      const at = { id: evse.id, connectorId: connector.id }
      list.push(
        variable('Connector', 'Available', 'true', 'boolean', 'ReadOnly', { evse: at }),
        variable('Connector', 'AvailabilityState', 'Available', 'OptionList', 'ReadOnly', {
          evse: at,
          valuesList: 'Available,Occupied,Reserved,Unavailable,Faulted',
        }),
        variable('Connector', 'ConnectorType', connector.type, 'string', 'ReadOnly', { evse: at }),
        variable('Connector', 'SupplyPhases', '3', 'integer', 'ReadOnly', { evse: at }),
      )
    }
  }
  return list
}

export function createStationModel(options: StationOptions): StationModel {
  const evseCount = options.evses ?? 1
  const connectorsPerEvse = options.connectorsPerEvse ?? 1
  const evses: EvseState[] = Array.from({ length: evseCount }, (_, index) => ({
    id: index + 1,
    operative: true,
    connectors: Array.from({ length: connectorsPerEvse }, (_, connector) => ({
      id: connector + 1,
      type: options.connectorType ?? 'cType2',
      status: 'Available' as ConnectorStatus,
      operative: true,
    })),
  }))
  return {
    identity: {
      id: options.id,
      vendorName: options.vendorName ?? 'OCPP Harness',
      model: options.model ?? 'HX-1',
      serialNumber: options.serialNumber ?? `HX-${options.id.slice(-12)}`,
      firmwareVersion: options.firmwareVersion ?? '1.0.0-harness',
    },
    evses,
    operative: true,
    variables: defaultDeviceModel(options, evses),
    transactions: new Map(),
    offlineQueue: [],
    localList: { version: 0, entries: new Map() },
    authCache: new Map(),
    chargingProfiles: [],
    reservations: new Map(),
    firmware: { status: 'Idle' },
    log: { status: 'Idle' },
    publishFirmware: { status: 'Idle' },
    certificates: [],
    displayMessages: new Map(),
    monitors: new Map(),
    monitoring: { base: 'All', severityLevel: 9, nextMonitorId: 1 },
    networkProfiles: new Map(),
    bootAccepted: false,
    heartbeatIntervalS: 300,
    meterWh: new Map(evses.map((evse) => [evse.id, 0])),
    nextTransactionNumber: 1,
    scheduledAvailability: [],
  }
}

// ── Pure helpers ────────────────────────────────────────────────────────────

const same = (a?: string, b?: string) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase()

export interface VariableRef {
  component: { name: string; instance?: string; evse?: { id: number; connectorId?: number } }
  variable: { name: string; instance?: string }
}

export type VariableLookup =
  | { found: 'variable'; entry: DeviceModelVariable }
  | { found: 'component' }
  | { found: 'none' }

/** Component and variable names are case-insensitive per Part 2 §2.6.4. */
export function findVariable(model: StationModel, ref: VariableRef): VariableLookup {
  const componentMatches = (entry: DeviceModelVariable) =>
    same(entry.component.name, ref.component.name) &&
    same(entry.component.instance, ref.component.instance) &&
    (entry.component.evse?.id ?? null) === (ref.component.evse?.id ?? null) &&
    (entry.component.evse?.connectorId ?? null) === (ref.component.evse?.connectorId ?? null)
  const inComponent = model.variables.filter(componentMatches)
  if (inComponent.length === 0) return { found: 'none' }
  const entry = inComponent.find(
    (candidate) => same(candidate.variable.name, ref.variable.name) && same(candidate.variable.instance, ref.variable.instance),
  )
  return entry ? { found: 'variable', entry } : { found: 'component' }
}

export function getVariableValue(model: StationModel, component: string, name: string, instance?: string): string | undefined {
  const lookup = findVariable(model, { component: { name: component }, variable: { name, instance } })
  return lookup.found === 'variable' ? lookup.entry.attributes.find((a) => a.type === 'Actual')?.value : undefined
}

export function setVariableValue(model: StationModel, component: string, name: string, value: string, instance?: string): void {
  const lookup = findVariable(model, { component: { name: component }, variable: { name, instance } })
  if (lookup.found !== 'variable') throw new Error(`Unknown variable ${component}.${name}`)
  const attribute = lookup.entry.attributes.find((a) => a.type === 'Actual')
  if (attribute) attribute.value = value
}

export function findEvse(model: StationModel, evseId: number): EvseState | undefined {
  return model.evses.find((evse) => evse.id === evseId)
}

export function findConnector(model: StationModel, evseId: number, connectorId: number): ConnectorState | undefined {
  return findEvse(model, evseId)?.connectors.find((connector) => connector.id === connectorId)
}

export function activeTransactionOn(model: StationModel, evseId: number): Transaction | undefined {
  const id = findEvse(model, evseId)?.transactionId
  return id ? model.transactions.get(id) : undefined
}

/** Checks a SetVariables value against the variable's declared characteristics. */
export function valueViolatesCharacteristics(entry: DeviceModelVariable, value: string): boolean {
  const { dataType, minLimit, maxLimit, valuesList } = entry.characteristics
  const options = valuesList?.split(',').map((item) => item.trim())
  switch (dataType) {
    case 'boolean':
      return value !== 'true' && value !== 'false'
    case 'integer':
      if (!/^-?\d+$/.test(value)) return true
      return (minLimit !== undefined && Number(value) < minLimit) || (maxLimit !== undefined && Number(value) > maxLimit)
    case 'decimal':
      if (!/^-?\d+(\.\d+)?$/.test(value)) return true
      return (minLimit !== undefined && Number(value) < minLimit) || (maxLimit !== undefined && Number(value) > maxLimit)
    case 'dateTime':
      return Number.isNaN(Date.parse(value))
    case 'OptionList':
      return options !== undefined && !options.includes(value)
    case 'MemberList':
    case 'SequenceList':
      return options !== undefined && value !== '' && value.split(',').some((item) => !options.includes(item.trim()))
    default:
      return maxLimit !== undefined && value.length > maxLimit
  }
}
