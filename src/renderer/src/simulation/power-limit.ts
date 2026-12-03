// ---------------------------------------------------------------------------
// Power limits
// ---------------------------------------------------------------------------
// One place that decides how much power an EVSE may deliver. The delivered
// power is always min(rated power, active charging profile limit, EV limit),
// and the rated power itself can never exceed what the connector's voltage
// and current ratings allow.
// ---------------------------------------------------------------------------

import type { ChargerConfig, ConnectorConfig } from '../types/charger'

/** Line-to-neutral voltage used to turn an amp limit into power on AC. */
export const AC_PHASE_VOLTAGE = 230

function isUsable(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/**
 * AC connector types. In the OCPP ConnectorEnumType the `c`/`s` prefix means
 * cable (tethered) or socket and says nothing about AC or DC: cType1 and
 * cType2 are tethered AC connectors.
 */
const AC_CONNECTOR_TYPES = new Set<ConnectorConfig['type']>(['cType1', 'cType2', 'sType1', 'sType2', 'sType3'])

/**
 * True for a DC connector. A connector with a phase configuration is AC, and
 * so is every Type 1/2/3 connector; CCS, CHAdeMO/ChaoJi, GB/T and Tesla
 * without phases are DC.
 */
export function isDcConnector(connector: Pick<ConnectorConfig, 'type' | 'phaseConfig'>): boolean {
  if (connector.phaseConfig) return false
  return !AC_CONNECTOR_TYPES.has(connector.type)
}

/**
 * Power the connector hardware can physically carry, from its voltage and
 * current ratings. DC: V x A. AC three phase: sqrt(3) x V(line) x A.
 * AC single phase: V x A. Returns null when the ratings are missing.
 */
export function electricalRatingKw(
  connector: Pick<ConnectorConfig, 'type' | 'maxVoltage' | 'maxAmperage' | 'phaseConfig'>,
): number | null {
  const { maxVoltage, maxAmperage } = connector
  if (!isUsable(maxVoltage) || !isUsable(maxAmperage) || maxVoltage === 0 || maxAmperage === 0) {
    return null
  }
  const watts = isDcConnector(connector)
    ? maxVoltage * maxAmperage
    : connector.phaseConfig?.count === 3
      ? Math.sqrt(3) * maxVoltage * maxAmperage
      : maxVoltage * maxAmperage
  return Math.round(watts / 10) / 100
}

/**
 * The rated power of a connector: its configured maximum, never above what
 * its electrical ratings allow.
 */
export function ratedPowerKw(connector: ConnectorConfig): number {
  const configured = isUsable(connector.maxPowerKw) ? connector.maxPowerKw : 0
  const electrical = electricalRatingKw(connector)
  return electrical === null ? configured : Math.min(configured, electrical)
}

/** Clamp a value the user typed for a connector's maximum power. */
export function clampConnectorPowerKw(connector: ConnectorConfig, requestedKw: number): number {
  if (!Number.isFinite(requestedKw) || requestedKw < 0) return 0
  const electrical = electricalRatingKw(connector)
  return electrical === null ? requestedKw : Math.min(requestedKw, electrical)
}

/**
 * Power the EVSE may deliver right now: the smallest of the rated power, the
 * active charging profile limit and the EV's own limit. Missing limits do not
 * constrain; the rated power always does.
 */
export function deliverablePowerKw(limits: {
  ratedKw: number
  profileLimitKw?: number | null
  evMaxKw?: number | null
}): number {
  let limit = isUsable(limits.ratedKw) ? limits.ratedKw : 0
  if (isUsable(limits.profileLimitKw)) limit = Math.min(limit, limits.profileLimitKw)
  if (isUsable(limits.evMaxKw)) limit = Math.min(limit, limits.evMaxKw)
  return limit
}

/** Convert a charging schedule limit to kW. */
export function scheduleLimitToKw(
  limit: number,
  unit: 'W' | 'A',
  phases: number,
  phaseVoltage: number = AC_PHASE_VOLTAGE,
): number {
  if (unit === 'W') return limit / 1000
  const usedPhases = phases >= 1 && phases <= 3 ? phases : 3
  return (limit * phaseVoltage * usedPhases) / 1000
}

/** Highest schedule limit (in W or A) that stays within a rated power. */
export function maxScheduleLimit(
  ratedKw: number,
  unit: 'W' | 'A',
  phases: number,
  phaseVoltage: number = AC_PHASE_VOLTAGE,
): number {
  const ratedW = Math.max(0, ratedKw) * 1000
  if (unit === 'W') return Math.floor(ratedW)
  const usedPhases = phases >= 1 && phases <= 3 ? phases : 3
  return Math.floor((ratedW / (phaseVoltage * usedPhases)) * 10) / 10
}

/**
 * Rated power of an EVSE (the strongest of its connectors, since an EVSE
 * charges through one connector at a time), or of the whole station for
 * evseId 0 (the sum of its EVSEs). Null when the EVSE does not exist.
 */
export function evseRatedPowerKw(
  config: Pick<ChargerConfig, 'evses'> | undefined,
  evseId: number,
): number | null {
  if (!config) return null
  const ratingOf = (connectors: ConnectorConfig[]): number =>
    connectors.reduce((max, c) => Math.max(max, ratedPowerKw(c)), 0)
  if (evseId === 0) {
    if (config.evses.length === 0) return null
    return config.evses.reduce((sum, evse) => sum + ratingOf(evse.connectors), 0)
  }
  const evse = config.evses.find((e) => e.id === evseId)
  return evse ? ratingOf(evse.connectors) : null
}

/**
 * How amp limits convert to power on a connector. AC: its phases at the
 * line-to-neutral voltage. DC: one conductor at the DC bus voltage (the live
 * one when known, else the connector's maximum voltage).
 */
export function connectorLimitOptions(
  connector: Pick<ConnectorConfig, 'type' | 'phaseConfig' | 'maxVoltage'>,
  dcBusVoltage?: number,
): { phases: number; phaseVoltage: number; dc: boolean } {
  if (isDcConnector(connector)) {
    const voltage = isUsable(dcBusVoltage) && dcBusVoltage > 0
      ? dcBusVoltage
      : isUsable(connector.maxVoltage) && connector.maxVoltage > 0 ? connector.maxVoltage : 400
    return { phases: 1, phaseVoltage: voltage, dc: true }
  }
  return { phases: connector.phaseConfig?.count ?? 1, phaseVoltage: AC_PHASE_VOLTAGE, dc: false }
}
