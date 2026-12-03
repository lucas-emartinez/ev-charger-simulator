// ---------------------------------------------------------------------------
// Smart charging helpers shared by the OCPP 1.6 and 2.0.1 handlers
// ---------------------------------------------------------------------------

import type { ChargingProfile, ChargingSchedule, ChargingSchedulePeriod, LimitOptions } from '../stores/charging-profile-store'
import { AC_PHASE_VOLTAGE, maxScheduleLimit } from '../simulation/power-limit'
import type { ProtocolContext } from './base'

export interface CompositeRequest {
  durationSec?: number
  /** Requested unit; W when absent */
  chargingRateUnit?: string
  /** Start of the composite schedule; defaults to now */
  now?: Date
}

/** Convert a kW limit to the requested unit, never above the rated power. */
function toUnit(kw: number, ratedKw: number, unit: 'W' | 'A', opts: LimitOptions): number {
  const phases = opts.dc ? 1 : (opts.phases ?? 3)
  const voltage = opts.phaseVoltage ?? AC_PHASE_VOLTAGE
  const cap = maxScheduleLimit(ratedKw, unit, phases, voltage)
  const value = unit === 'W'
    ? Math.floor(kw * 1000)
    : Math.floor(((kw * 1000) / (voltage * phases)) * 10) / 10
  return Math.min(value, cap)
}

/**
 * Composite schedule for an EVSE (OCPP 1.6 section 5.7, 2.0.1 K08): the limit
 * the EVSE actually enforces over [now, now + duration], built from every
 * valid profile with the same purpose rules the meter uses (station maximum
 * min'ed with TxProfile, or TxDefaultProfile when there is none), capped at the
 * rated power and given in the requested unit. Null when the EVSE does not
 * exist.
 */
export function compositeSchedule(
  context: ProtocolContext,
  evseId: number,
  request: CompositeRequest = {},
): ChargingSchedule | null {
  const ratedKw = context.ratedPowerKw(evseId)
  if (ratedKw === null) return null

  const now = request.now ?? new Date()
  const unit: 'W' | 'A' = request.chargingRateUnit === 'A' ? 'A' : 'W'
  const duration = request.durationSec !== undefined && request.durationSec > 0 ? request.durationSec : 0
  const base = context.limitOptions?.(evseId, now) ?? {}
  // Schedules with no fixed start run from the transaction start, or from now
  // when there is no transaction, so they do not slide with the evaluation time.
  const transactionStart = base.transactionStart ?? now

  const offsets = context.profiles.changeOffsets(evseId, now, Math.max(duration, 1), transactionStart)
  const periods: ChargingSchedulePeriod[] = []
  for (const offset of offsets) {
    const at = new Date(now.getTime() + offset * 1000)
    const limitKw = context.profiles.getEffectiveLimitKw(evseId, { ...base, transactionStart, now: at })
    const limit = toUnit(limitKw === null ? ratedKw : Math.min(limitKw, ratedKw), ratedKw, unit, base)
    if (periods.length > 0 && periods[periods.length - 1].limit === limit) continue
    periods.push({
      startPeriod: offset,
      limit,
      ...(unit === 'A' && !base.dc && base.phases !== undefined ? { numberPhases: base.phases } : {}),
    })
  }

  return {
    chargingRateUnit: unit,
    chargingSchedulePeriod: periods,
    ...(request.durationSec !== undefined ? { duration: request.durationSec } : {}),
  }
}

const STATION_MAX_PURPOSES = new Set(['ChargePointMaxProfile', 'ChargingStationMaxProfile'])

/**
 * Why a SetChargingProfile must be rejected, or null when it may be installed.
 * A station maximum only goes on id 0 (OCPP 1.6 section 3.13.1, 2.0.1 K01).
 * A TxProfile needs an EVSE with a running transaction (1.6 sections 3.13.1
 * and 5.16, 2.0.1 K01.FR.09 / K01.FR.16) and, when it names one (always on
 * 2.0.1, K01.FR.03), that very transaction.
 */
export function chargingProfileRejection(
  context: ProtocolContext,
  evseId: number,
  profile: ChargingProfile,
  requireTransactionId: boolean,
): string | null {
  const purpose = profile.chargingProfilePurpose
  if (STATION_MAX_PURPOSES.has(purpose) && evseId !== 0) return 'InvalidValue'
  if (purpose !== 'TxProfile') return null
  if (evseId === 0) return 'InvalidValue'
  const running = context.activeTransactionId(evseId)
  if (running === null) return 'TxNotFound'
  if (profile.transactionId === undefined || profile.transactionId === null) {
    return requireTransactionId ? 'InvalidValue' : null
  }
  return String(profile.transactionId) === String(running) ? null : 'TxNotFound'
}
