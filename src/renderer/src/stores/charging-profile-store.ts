// ---------------------------------------------------------------------------
// Charging Profile Registry (one per charger instance)
// ---------------------------------------------------------------------------
// Holds the charging profiles a CSMS installed with SetChargingProfile (or the
// user added from the Smart Charging tab) and works out the limit they put on
// an EVSE right now.
//
// Each charger tab gets its own registry: a profile sent to one simulated
// charger must never limit another one.
//
// Limit rules (OCPP 1.6 section 3.13, OCPP 2.0.1 K01/K08):
//  - Within one purpose, the valid profile with the highest stackLevel wins;
//    an EVSE-specific profile beats a station-wide one on the same level.
//  - TxProfile replaces TxDefaultProfile for the EVSE.
//  - ChargePointMaxProfile / ChargingStationMaxProfile caps the station on
//    top of that, so the effective limit is the minimum of the two.
// ---------------------------------------------------------------------------

import { scheduleLimitToKw, AC_PHASE_VOLTAGE } from '../simulation/power-limit'

export interface ChargingSchedulePeriod {
  startPeriod: number
  limit: number
  numberPhases?: number
}

export interface ChargingSchedule {
  chargingRateUnit: 'W' | 'A'
  chargingSchedulePeriod: ChargingSchedulePeriod[]
  duration?: number
  startSchedule?: string
  minChargingRate?: number
}

export interface ChargingProfile {
  /** OCPP 1.6 name */
  chargingProfileId?: number
  /** OCPP 2.0.1 name */
  id?: number
  stackLevel: number
  chargingProfilePurpose: string
  chargingProfileKind: string
  recurrencyKind?: 'Daily' | 'Weekly'
  chargingSchedule: ChargingSchedule | ChargingSchedule[]
  validFrom?: string
  validTo?: string
  /** Transaction a TxProfile belongs to */
  transactionId?: string | number
}

export interface InstalledProfile {
  /** EVSE the profile applies to (OCPP 1.6 connectorId); 0 = whole station */
  evseId: number
  profile: ChargingProfile
}

export interface ClearCriteria {
  id?: number
  evseId?: number
  purpose?: string
  stackLevel?: number
}

export interface LimitOptions {
  now?: Date
  /** Start of the running transaction, used by Relative profiles */
  transactionStart?: Date
  /** Phases the EVSE uses, for amp limits without numberPhases */
  phases?: number
  /** Voltage per phase for amp limits; the DC bus voltage on a DC EVSE */
  phaseVoltage?: number
  /** DC EVSE: amp limits are amps on the DC bus, numberPhases does not apply */
  dc?: boolean
  /**
   * Power the other charging EVSEs of the station want right now (their
   * limit without the station maximum), so the station maximum is shared.
   */
  peerDemandsKw?: number[]
}

const STATION_MAX_PURPOSES = new Set(['ChargePointMaxProfile', 'ChargingStationMaxProfile'])

export function profileId(profile: ChargingProfile): number | undefined {
  return profile.chargingProfileId ?? profile.id
}

function schedulesOf(profile: ChargingProfile): ChargingSchedule[] {
  const raw = profile.chargingSchedule
  return (Array.isArray(raw) ? raw : [raw]).filter(Boolean)
}

function isValidAt(profile: ChargingProfile, now: Date): boolean {
  if (profile.validFrom && new Date(profile.validFrom) > now) return false
  if (profile.validTo && new Date(profile.validTo) < now) return false
  return true
}

/** When a schedule starts: the transaction start for Relative profiles and
 *  schedules without a startSchedule, `now` when there is no transaction. */
function scheduleStart(
  profile: ChargingProfile,
  schedule: ChargingSchedule,
  now: Date,
  transactionStart?: Date,
): Date {
  if (profile.chargingProfileKind !== 'Relative' && schedule.startSchedule) {
    return new Date(schedule.startSchedule)
  }
  return transactionStart ?? now
}

function recurrenceCycleSec(profile: ChargingProfile): number | null {
  if (profile.chargingProfileKind !== 'Recurring') return null
  return profile.recurrencyKind === 'Weekly' ? 7 * 86400 : 86400
}

/** Seconds into the schedule, or null when the schedule is not running now. */
function elapsedSeconds(
  profile: ChargingProfile,
  schedule: ChargingSchedule,
  now: Date,
  transactionStart?: Date,
): number | null {
  const start = scheduleStart(profile, schedule, now, transactionStart)
  let elapsed = (now.getTime() - start.getTime()) / 1000
  const cycle = recurrenceCycleSec(profile)
  if (cycle !== null && elapsed >= 0) elapsed %= cycle
  if (elapsed < 0) return null
  if (schedule.duration !== undefined && elapsed > schedule.duration) return null
  return elapsed
}

function limitOfProfile(profile: ChargingProfile, opts: Required<Pick<LimitOptions, 'now' | 'phases' | 'phaseVoltage'>> & LimitOptions): number | null {
  if (!isValidAt(profile, opts.now)) return null
  for (const schedule of schedulesOf(profile)) {
    if (!schedule.chargingSchedulePeriod?.length) continue
    const elapsed = elapsedSeconds(profile, schedule, opts.now, opts.transactionStart)
    if (elapsed === null) continue
    const periods = [...schedule.chargingSchedulePeriod].sort((a, b) => a.startPeriod - b.startPeriod)
    let active: ChargingSchedulePeriod | undefined
    for (const period of periods) {
      if (period.startPeriod <= elapsed) active = period
      else break
    }
    if (!active) continue
    return scheduleLimitToKw(
      active.limit,
      schedule.chargingRateUnit,
      opts.dc ? 1 : (active.numberPhases ?? opts.phases),
      opts.phaseVoltage,
    )
  }
  return null
}

type Listener = () => void

export class ChargingProfileRegistry {
  private profiles: InstalledProfile[] = []
  private listeners = new Set<Listener>()

  list(): InstalledProfile[] {
    return this.profiles
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private changed(next: InstalledProfile[]): void {
    this.profiles = next
    this.listeners.forEach((l) => l())
  }

  /**
   * Install a profile. A profile with the same id is replaced, and so is a
   * profile with the same purpose and stack level on the same EVSE
   * (OCPP 2.0.1 K01.FR.05, OCPP 1.6 section 3.13.2).
   */
  install(evseId: number, profile: ChargingProfile): void {
    const id = profileId(profile)
    this.changed([
      ...this.profiles.filter((p) => {
        if (id !== undefined && profileId(p.profile) === id) return false
        return !(
          p.evseId === evseId
          && p.profile.chargingProfilePurpose === profile.chargingProfilePurpose
          && p.profile.stackLevel === profile.stackLevel
        )
      }),
      { evseId, profile },
    ])
  }

  /**
   * Remove the profiles matching every given criterion. No criteria clears
   * everything. Returns how many profiles were removed.
   */
  clear(criteria: ClearCriteria = {}): number {
    const matches = (p: InstalledProfile): boolean =>
      (criteria.id === undefined || profileId(p.profile) === criteria.id)
      && (criteria.evseId === undefined || p.evseId === criteria.evseId)
      && (criteria.purpose === undefined || p.profile.chargingProfilePurpose === criteria.purpose)
      && (criteria.stackLevel === undefined || p.profile.stackLevel === criteria.stackLevel)
    const kept = this.profiles.filter((p) => !matches(p))
    const removed = this.profiles.length - kept.length
    if (removed > 0) this.changed(kept)
    return removed
  }

  /** The winning profile of a purpose group for an EVSE, as a kW limit. */
  private groupLimit(
    evseId: number,
    purposes: (purpose: string) => boolean,
    opts: Required<Pick<LimitOptions, 'now' | 'phases' | 'phaseVoltage'>> & LimitOptions,
  ): number | null {
    const candidates = this.profiles
      .filter((p) => purposes(p.profile.chargingProfilePurpose))
      .filter((p) => p.evseId === evseId || p.evseId === 0)
      .sort((a, b) => {
        const level = (b.profile.stackLevel ?? 0) - (a.profile.stackLevel ?? 0)
        if (level !== 0) return level
        // EVSE-specific beats station-wide on the same stack level
        return (b.evseId === evseId ? 1 : 0) - (a.evseId === evseId ? 1 : 0)
      })
    for (const { profile } of candidates) {
      const limit = limitOfProfile(profile, opts)
      if (limit !== null) return limit
    }
    return null
  }

  /**
   * Offsets in seconds from `from`, within [0, horizonSec), at which the
   * limit on an EVSE may change: profile validity bounds, schedule period
   * starts (repeated for recurring profiles) and schedule ends.
   */
  changeOffsets(evseId: number, from: Date, horizonSec: number, transactionStart?: Date): number[] {
    const offsets = new Set<number>([0])
    const add = (ms: number): void => {
      const offset = Math.ceil((ms - from.getTime()) / 1000)
      if (offset > 0 && offset < horizonSec) offsets.add(offset)
    }
    const horizonEnd = from.getTime() + horizonSec * 1000
    for (const { evseId: id, profile } of this.profiles) {
      if (id !== evseId && id !== 0) continue
      if (profile.validFrom) add(new Date(profile.validFrom).getTime())
      // validTo is inclusive: the profile stops applying just after it
      if (profile.validTo) add(new Date(profile.validTo).getTime() + 1)
      for (const schedule of schedulesOf(profile)) {
        const start = scheduleStart(profile, schedule, from, transactionStart).getTime()
        const cycle = recurrenceCycleSec(profile)
        const cycleMs = cycle === null ? 0 : cycle * 1000
        let first = start
        if (cycleMs > 0 && first < from.getTime()) {
          first += Math.floor((from.getTime() - first) / cycleMs) * cycleMs
        }
        for (let base = first; base < horizonEnd; base += cycleMs) {
          for (const period of schedule.chargingSchedulePeriod ?? []) add(base + period.startPeriod * 1000)
          // duration is inclusive in elapsedSeconds, so the end is just after it
          if (schedule.duration !== undefined) add(base + schedule.duration * 1000 + 1)
          if (cycleMs === 0) break
        }
      }
    }
    return [...offsets].sort((a, b) => a - b)
  }

  private resolve(options: LimitOptions) {
    return {
      ...options,
      now: options.now ?? new Date(),
      phases: options.phases ?? 3,
      phaseVoltage: options.phaseVoltage ?? AC_PHASE_VOLTAGE,
    }
  }

  /**
   * Transaction limit in kW on an EVSE: its TxProfile, or the TxDefaultProfile
   * when there is none. The station maximum is not included.
   */
  getTxLimitKw(evseId: number, options: LimitOptions = {}): number | null {
    const opts = this.resolve(options)
    return this.groupLimit(evseId, (p) => p === 'TxProfile', opts)
      ?? this.groupLimit(evseId, (p) => p === 'TxDefaultProfile', opts)
  }

  /**
   * Effective power limit in kW the profiles put on an EVSE now, or null when
   * no valid profile constrains it. The station maximum
   * (ChargePointMaxProfile / ChargingStationMaxProfile) limits the whole
   * station, so the EVSE only gets its share of it next to the other EVSEs
   * that are charging (`peerDemandsKw`).
   */
  getEffectiveLimitKw(evseId: number, options: LimitOptions = {}): number | null {
    const opts = this.resolve(options)
    const stationTotal = this.groupLimit(evseId, (p) => STATION_MAX_PURPOSES.has(p), opts)
    const stationMax = stationTotal === null
      ? null
      : stationShareKw(stationTotal, options.peerDemandsKw ?? [])
    const txLimit = this.getTxLimitKw(evseId, options)

    if (stationMax === null) return txLimit
    if (txLimit === null) return stationMax
    return Math.min(stationMax, txLimit)
  }
}

/**
 * Share of a station-wide limit for one EVSE, next to peers that want
 * `peerDemandsKw`. Max-min fair (water filling): peers wanting less than an
 * equal share keep what they want and the rest is split evenly. Every EVSE
 * computing its share this way never makes the station total exceed
 * `stationKw`, because each one treats its own demand as unbounded.
 */
export function stationShareKw(stationKw: number, peerDemandsKw: number[]): number {
  const total = Math.max(0, stationKw)
  const demands = peerDemandsKw
    .map((d) => (Number.isFinite(d) ? Math.max(0, d) : Number.POSITIVE_INFINITY))
    .sort((a, b) => a - b)
  let remaining = total
  let sharers = demands.length + 1
  for (const demand of demands) {
    const level = remaining / sharers
    if (demand >= level) return level
    remaining -= demand
    sharers -= 1
  }
  return remaining
}

// -- Per-instance registries ------------------------------------------------

const registries = new Map<string, ChargingProfileRegistry>()

export function getChargingProfileRegistry(instanceId: string): ChargingProfileRegistry {
  let registry = registries.get(instanceId)
  if (!registry) {
    registry = new ChargingProfileRegistry()
    registries.set(instanceId, registry)
  }
  return registry
}

export function removeChargingProfileRegistry(instanceId: string): void {
  registries.delete(instanceId)
}
