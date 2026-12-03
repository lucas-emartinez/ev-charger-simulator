// ---------------------------------------------------------------------------
// Device Configuration Store
// ---------------------------------------------------------------------------
// Shared store for OCPP 1.6 configuration keys and OCPP 2.0.1+ device model
// variables. Both the ConfigPanel UI and protocol incoming handlers read and
// write through this store so that GetConfiguration / GetVariables / etc.
// respond with the values the user has configured in the UI.
// ---------------------------------------------------------------------------

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createStateStorage, mergeConfigKeys, mergeDeviceVariables } from './persisted-state'

// -- Types ------------------------------------------------------------------

export interface ConfigKey {
  key: string
  value: string
  readonly: boolean
}

export interface DeviceVariable {
  component: string
  variable: string
  value: string
  mutability: 'ReadOnly' | 'ReadWrite' | 'WriteOnly'
  type: 'string' | 'integer' | 'decimal' | 'boolean'
  unit?: string
}

interface DeviceConfigStore {
  // OCPP 1.6 config keys
  configKeys: ConfigKey[]

  // OCPP 2.0.1+ device model
  deviceVariables: DeviceVariable[]

  // -- OCPP 1.6 operations --------------------------------------------------

  /** Get a single config value by key name. */
  getConfigValue: (key: string) => string | undefined

  /** Set a config value. Returns false if the key is readonly. */
  setConfigValue: (key: string, value: string) => boolean

  /** Return all config keys (for GetConfiguration with no filter). */
  getAllConfigKeys: () => ConfigKey[]

  /** Add a new custom config key. */
  addConfigKey: (key: string, value: string, readonly: boolean) => void

  /** Remove a config key by name. */
  removeConfigKey: (key: string) => void

  /** Reset all config keys to defaults. */
  resetConfigKeys: () => void

  // -- OCPP 2.x operations --------------------------------------------------

  /** Look up a single device variable by component + variable name. */
  getVariable: (component: string, variable: string) => DeviceVariable | undefined

  /** Set a device variable value. Returns false if readonly. */
  setVariable: (component: string, variable: string, value: string) => boolean

  /** Return all device variables. */
  getAllVariables: () => DeviceVariable[]

  /** Return all variables for a given component. */
  getComponentVariables: (component: string) => DeviceVariable[]

  /** Reset all device variables to defaults. */
  resetDeviceVariables: () => void

  /**
   * Force-set a device variable regardless of mutability.
   * Used internally by the simulator when applying presets.
   * OCPP SetVariables still respects mutability via setVariable().
   */
  forceSetVariable: (component: string, variable: string, value: string) => void

  // -- Initialization -------------------------------------------------------

  /** Load default values for both OCPP 1.6 keys and device model. */
  initDefaults: () => void
}

// -- Default data -----------------------------------------------------------

// OCPP 1.6 default keys  [key, value, readonly]
const RAW_16: [string, string, boolean][] = [
  ['AllowOfflineTxForUnknownId', 'false', false],
  ['AuthorizationCacheEnabled', 'true', false],
  ['AuthorizeRemoteTxRequests', 'true', false],
  ['ClockAlignedDataInterval', '0', false],
  ['ConnectionTimeOut', '60', false],
  ['GetConfigurationMaxKeys', '50', true],
  ['HeartbeatInterval', '30', false],
  ['LocalAuthorizeOffline', 'true', false],
  ['LocalPreAuthorize', 'false', false],
  ['MeterValuesAlignedData', 'Energy.Active.Import.Register', false],
  ['MeterValuesSampledData', 'Power.Active.Import,Energy.Active.Import.Register,SoC', false],
  ['MeterValueSampleInterval', '10', false],
  ['NumberOfConnectors', '2', true],
  ['ResetRetries', '3', false],
  ['StopTransactionOnEVSideDisconnect', 'true', false],
  ['StopTransactionOnInvalidId', 'true', false],
  ['StopTxnAlignedData', '', false],
  ['StopTxnSampledData', 'Energy.Active.Import.Register', false],
  ['SupportedFeatureProfiles', 'Core,FirmwareManagement,LocalAuthListManagement,SmartCharging', true],
  ['TransactionMessageAttempts', '3', false],
  ['TransactionMessageRetryInterval', '30', false],
  ['UnlockConnectorOnEVSideDisconnect', 'true', false],
  ['WebSocketPingInterval', '30', false],
  ['ChargeProfileMaxStackLevel', '5', true],
  ['ChargingScheduleAllowedChargingRateUnit', 'Current,Power', true],
  ['ChargingScheduleMaxPeriods', '24', true],
  ['MaxChargingProfilesInstalled', '10', true],
  ['LocalAuthListEnabled', 'true', false],
  ['LocalAuthListMaxLength', '100', true],
  ['SendLocalListMaxLength', '20', true],
  ['SupportedFileTransferProtocols', 'FTP,HTTP', true],
  ['AuthorizationKey', '', false],
  ['CpoName', 'Example CPO', false],
  ['SecurityProfile', '0', false],
]

function buildDefaultConfigKeys(): ConfigKey[] {
  return RAW_16.map(([key, value, readonly]) => ({ key, value, readonly }))
}

// OCPP 2.0.1+ device model  [component, variable, value, mutability, type, unit?]
type Mutability = 'ReadOnly' | 'ReadWrite' | 'WriteOnly'
type VarType = 'string' | 'integer' | 'decimal' | 'boolean'
type DmTuple = [string, string, string, Mutability, VarType, string?]

const RAW_DM: DmTuple[] = [
  ['ChargingStation', 'AvailabilityState', 'Available', 'ReadOnly', 'string'],
  ['ChargingStation', 'Model', 'Simulator V2', 'ReadOnly', 'string'],
  ['ChargingStation', 'VendorName', 'EVChargerSim', 'ReadOnly', 'string'],
  ['ChargingStation', 'SerialNumber', 'SIM-V2-001', 'ReadOnly', 'string'],
  ['ChargingStation', 'FirmwareVersion', '1.0.0', 'ReadOnly', 'string'],
  ['ChargingStation', 'Power', '150', 'ReadOnly', 'decimal', 'kW'],
  ['EVSE', 'AvailabilityState', 'Available', 'ReadOnly', 'string'],
  ['EVSE', 'Power', '150', 'ReadOnly', 'decimal', 'kW'],
  ['EVSE', 'SupplyPhases', '3', 'ReadOnly', 'integer'],
  ['Connector', 'AvailabilityState', 'Available', 'ReadOnly', 'string'],
  ['Connector', 'ConnectorType', 'cCCS2', 'ReadOnly', 'string'],
  ['Controller', 'NetworkConnectionProfiles', '[{"priority":1}]', 'ReadWrite', 'string'],
  ['SecurityCtrlr', 'BasicAuthPassword', '', 'WriteOnly', 'string'],
  ['SecurityCtrlr', 'OrganizationName', 'EVChargerSim', 'ReadWrite', 'string'],
  ['SecurityCtrlr', 'SecurityProfile', '0', 'ReadWrite', 'integer'],
  ['SecurityCtrlr', 'Identity', 'SIM-001', 'ReadOnly', 'string'],
  ['AuthCtrlr', 'Enabled', 'true', 'ReadWrite', 'boolean'],
  ['AuthCtrlr', 'AuthorizeRemoteStart', 'true', 'ReadWrite', 'boolean'],
  ['AuthCtrlr', 'LocalAuthorizeOffline', 'true', 'ReadWrite', 'boolean'],
  ['AuthCtrlr', 'OfflineTxForUnknownIdEnabled', 'false', 'ReadWrite', 'boolean'],
  ['AuthCtrlr', 'LocalPreAuthorize', 'false', 'ReadWrite', 'boolean'],
  ['SmartChargingCtrlr', 'Enabled', 'true', 'ReadWrite', 'boolean'],
  ['SmartChargingCtrlr', 'ProfileStackLevel', '5', 'ReadOnly', 'integer'],
  ['SmartChargingCtrlr', 'PeriodsPerSchedule', '24', 'ReadOnly', 'integer'],
  ['FirmwareCtrlr', 'FirmwareVersion', '1.0.0', 'ReadOnly', 'string'],
  ['FirmwareCtrlr', 'SupportedURI', 'ftp,http', 'ReadOnly', 'string'],
  ['MonitoringCtrlr', 'Enabled', 'true', 'ReadWrite', 'boolean'],
  ['MonitoringCtrlr', 'ItemsPerMessage', '10', 'ReadOnly', 'integer'],
  ['ClockCtrlr', 'DateTime', new Date().toISOString(), 'ReadOnly', 'string'],
  ['ClockCtrlr', 'TimeSource', 'NTP', 'ReadWrite', 'string'],
  ['ClockCtrlr', 'NtpServerUri', 'pool.ntp.org', 'ReadWrite', 'string'],
  ['DisplayCtrlr', 'Enabled', 'false', 'ReadWrite', 'boolean'],
  ['DisplayCtrlr', 'NumberOfDisplayMessages', '5', 'ReadOnly', 'integer'],
  ['TxCtrlr', 'EVConnectionTimeOut', '60', 'ReadWrite', 'integer', 's'],
  ['TxCtrlr', 'StopTxOnEVSideDisconnect', 'true', 'ReadWrite', 'boolean'],
  ['TxCtrlr', 'StopTxOnInvalidId', 'true', 'ReadWrite', 'boolean'],
  ['TxCtrlr', 'TxStartPoint', 'Authorized', 'ReadWrite', 'string'],
  ['TxCtrlr', 'TxStopPoint', 'EnergyTransfer', 'ReadWrite', 'string'],
  ['LocalAuthListCtrlr', 'Enabled', 'true', 'ReadWrite', 'boolean'],
  ['LocalAuthListCtrlr', 'Entries', '0', 'ReadOnly', 'integer'],
  ['LocalAuthListCtrlr', 'Storage', '100', 'ReadOnly', 'integer'],
  ['LocalAuthListCtrlr', 'BytesPerMessageSendLocalList', '65536', 'ReadOnly', 'integer'],
  // TxCtrlr - metering intervals and measurands
  ['TxCtrlr', 'TxUpdatedInterval', '30', 'ReadWrite', 'integer', 's'],
  ['TxCtrlr', 'TxStartedMeasurands', 'Energy.Active.Import.Register,Power.Active.Import,Current.Import,Voltage,SoC,Temperature', 'ReadWrite', 'string'],
  ['TxCtrlr', 'TxUpdatedMeasurands', 'Energy.Active.Import.Register,Power.Active.Import,Current.Import,Voltage,SoC,Temperature', 'ReadWrite', 'string'],
  ['TxCtrlr', 'TxEndedMeasurands', 'Energy.Active.Import.Register,Power.Active.Import', 'ReadWrite', 'string'],
  // SampledDataCtrlr
  ['SampledDataCtrlr', 'TxUpdatedInterval', '30', 'ReadWrite', 'integer', 's'],
  // ReservationCtrlr
  ['ReservationCtrlr', 'Enabled', 'true', 'ReadWrite', 'boolean'],
  ['ReservationCtrlr', 'NonEvseSpecific', 'true', 'ReadOnly', 'boolean'],
  // DisplayMessageCtrlr
  ['DisplayMessageCtrlr', 'Enabled', 'true', 'ReadWrite', 'boolean'],
  ['DisplayMessageCtrlr', 'DisplayMessages', '10', 'ReadOnly', 'integer'],
  // HeartbeatInterval at ChargingStation component level
  ['ChargingStation', 'HeartbeatInterval', '30', 'ReadWrite', 'integer', 's'],
  // OCPPCommCtrlr
  ['OCPPCommCtrlr', 'HeartbeatInterval', '30', 'ReadWrite', 'integer', 's'],
  ['OCPPCommCtrlr', 'WebSocketPingInterval', '30', 'ReadWrite', 'integer', 's'],
  ['OCPPCommCtrlr', 'NetworkConfigurationPriority', '1', 'ReadWrite', 'string'],
]

function buildDefaultDeviceVariables(): DeviceVariable[] {
  return RAW_DM.map(([component, variable, value, mutability, type, unit]) => ({
    component,
    variable,
    value,
    mutability,
    type,
    unit,
  }))
}

// -- Store ------------------------------------------------------------------

/** File the configuration keys and device model survive restarts in. */
export const DEVICE_CONFIG_FILENAME = 'device-config.json'

interface PersistedDeviceConfig {
  configKeys: ConfigKey[]
  deviceVariables: DeviceVariable[]
}

export const useDeviceConfigStore = create<DeviceConfigStore>()(
  persist<DeviceConfigStore, [], [], PersistedDeviceConfig>(
    (set, get) => ({
  configKeys: buildDefaultConfigKeys(),
  deviceVariables: buildDefaultDeviceVariables(),

  // -- OCPP 1.6 -------------------------------------------------------------

  getConfigValue: (key) => {
    return get().configKeys.find((k) => k.key === key)?.value
  },

  setConfigValue: (key, value) => {
    const entry = get().configKeys.find((k) => k.key === key)
    if (!entry) return false
    if (entry.readonly) return false
    set((state) => ({
      configKeys: state.configKeys.map((k) =>
        k.key === key ? { ...k, value } : k,
      ),
    }))
    return true
  },

  getAllConfigKeys: () => get().configKeys,

  addConfigKey: (key, value, readonly) => {
    if (get().configKeys.some((k) => k.key === key)) return
    set((state) => ({
      configKeys: [...state.configKeys, { key, value, readonly }],
    }))
  },

  removeConfigKey: (key) => {
    set((state) => ({
      configKeys: state.configKeys.filter((k) => k.key !== key),
    }))
  },

  resetConfigKeys: () => {
    set({ configKeys: buildDefaultConfigKeys() })
  },

  // -- OCPP 2.x -------------------------------------------------------------

  getVariable: (component, variable) => {
    return get().deviceVariables.find(
      (v) => v.component === component && v.variable === variable,
    )
  },

  setVariable: (component, variable, value) => {
    const entry = get().deviceVariables.find(
      (v) => v.component === component && v.variable === variable,
    )
    if (!entry) return false
    if (entry.mutability === 'ReadOnly') return false
    set((state) => ({
      deviceVariables: state.deviceVariables.map((v) =>
        v.component === component && v.variable === variable
          ? { ...v, value }
          : v,
      ),
    }))
    return true
  },

  getAllVariables: () => get().deviceVariables,

  getComponentVariables: (component) => {
    return get().deviceVariables.filter((v) => v.component === component)
  },

  resetDeviceVariables: () => {
    set({ deviceVariables: buildDefaultDeviceVariables() })
  },

  forceSetVariable: (component, variable, value) => {
    set((state) => ({
      deviceVariables: state.deviceVariables.map((v) =>
        v.component === component && v.variable === variable
          ? { ...v, value }
          : v,
      ),
    }))
  },

  // -- Initialization -------------------------------------------------------

  initDefaults: () => {
    set({
      configKeys: buildDefaultConfigKeys(),
      deviceVariables: buildDefaultDeviceVariables(),
    })
  },
    }),
    {
      // Keys and variables the user or the CSMS changes (HeartbeatInterval,
      // AuthorizationKey, SecurityCtrlr.BasicAuthPassword, ...) used to live
      // only in memory and were lost on every restart.
      name: DEVICE_CONFIG_FILENAME,
      version: 1,
      storage: createStateStorage<PersistedDeviceConfig>(),
      partialize: (state) => ({
        configKeys: state.configKeys,
        deviceVariables: state.deviceVariables,
      }),
      migrate: (persisted) => persisted as PersistedDeviceConfig,
      merge: (persisted, current) => {
        const saved = persisted as Partial<PersistedDeviceConfig> | undefined
        if (!saved) return current
        return {
          ...current,
          configKeys: mergeConfigKeys(buildDefaultConfigKeys(), saved.configKeys),
          deviceVariables: mergeDeviceVariables(buildDefaultDeviceVariables(), saved.deviceVariables),
        }
      },
    },
  ),
)
