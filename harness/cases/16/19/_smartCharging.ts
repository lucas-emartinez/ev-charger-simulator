/**
 * Shared by the 1.6 Smart Charging scripts (section 3.19). Not a case.
 *
 * The "<Configured ...>" values of those scripts that TestSystemConfig16 does not carry are fixed
 * here once. The product builds a 1.6 charging profile of its own only as a TxProfile for running
 * transactions under a site power limit (TC_057 validates that one). Every other profile and the
 * ClearChargingProfile / GetCompositeSchedule requests go through the generic protocol-control
 * endpoint with a payload the harness writes (`t.csms.sendAction`): the runner adds the
 * PASS-THROUGH note and the report counts those cases as PASS-THROUGH, not PASS.
 */
import type { TestContext16 } from '../../../src/dsl/context16.ts'

type Json = Record<string, unknown>

export const sc16 = {
  /** `<Configured stackLevel>`. */
  stackLevel: 1,
  /** `<Configured chargingRateUnit>` / `<Configured Charging Rate Unit>`. */
  chargingRateUnit: 'A',
  /** `<Configured duration>` of a charging schedule, seconds. */
  duration: 3600,
  /** `<Configured Charging Schedule Duration>` (GetCompositeSchedule.req.duration), seconds. */
  compositeDuration: 300,
  /** `<Configured startPeriod>`. */
  startPeriod: 0,
  /** `<Configured numberPhases>`. */
  numberPhases: 3,
}

export function isoNow(offsetSeconds = 0): string {
  return new Date(Date.now() + offsetSeconds * 1000).toISOString()
}

/** A chargingProfileId of this case's own (the CSMS may install profiles of its own). */
export function newProfileId(): number {
  return 100_000 + Math.floor(Math.random() * 1_000_000)
}

/** SetChargingProfile.req payload (OCPP 1.6 shape: connectorId + csChargingProfiles). */
export function profile16(options: {
  connectorId: number
  chargingProfileId: number
  purpose: 'ChargePointMaxProfile' | 'TxDefaultProfile' | 'TxProfile'
  kind?: 'Absolute' | 'Relative'
  transactionId?: number
  limit?: number
  stackLevel?: number
}): Json {
  const kind = options.kind ?? 'Absolute'
  const absolute = kind === 'Absolute'
  return {
    connectorId: options.connectorId,
    csChargingProfiles: {
      chargingProfileId: options.chargingProfileId,
      ...(options.transactionId !== undefined ? { transactionId: options.transactionId } : {}),
      stackLevel: options.stackLevel ?? sc16.stackLevel,
      chargingProfilePurpose: options.purpose,
      chargingProfileKind: kind,
      ...(absolute ? { validFrom: isoNow(), validTo: isoNow(sc16.duration) } : {}),
      chargingSchedule: {
        duration: sc16.duration,
        ...(absolute ? { startSchedule: isoNow() } : {}),
        chargingRateUnit: sc16.chargingRateUnit,
        chargingSchedulePeriod: [{ startPeriod: sc16.startPeriod, limit: options.limit ?? 6, numberPhases: sc16.numberPhases }],
      },
    },
  }
}

export function setChargingProfile(t: TestContext16, payload: Json) {
  return t.csms.sendAction('SetChargingProfile', payload)
}

/** chargingSchedulePeriod[0] of a SetChargingProfile.req / RemoteStartTransaction.req profile. */
export function firstPeriod(profile: Json): Json {
  const schedule = (profile?.chargingSchedule ?? {}) as Json
  return ((schedule.chargingSchedulePeriod as Json[] | undefined) ?? [])[0] ?? {}
}

/**
 * The validations shared by TC_057 and TC_059 for a TxProfile: recurrencyKind omitted, kind
 * Absolute or Relative; Absolute needs validFrom, validTo, startSchedule and duration; Relative
 * has no startSchedule. `prefix` names the field as the script does.
 */
export function checkTxProfileKind(t: TestContext16, profile: Json, prefix: string): void {
  const schedule = (profile?.chargingSchedule ?? {}) as Json
  t.absent(profile.recurrencyKind, `${prefix}.recurrencyKind`)
  t.oneOf(profile.chargingProfileKind, ['Absolute', 'Relative'], `${prefix}.chargingProfileKind`)
  if (profile.chargingProfileKind === 'Absolute') {
    t.present(profile.validFrom, `${prefix}.validFrom`)
    t.present(profile.validTo, `${prefix}.validTo`)
    t.present(schedule.startSchedule, `${prefix}.chargingSchedule.startSchedule`)
    t.present(schedule.duration, `${prefix}.chargingSchedule.duration`)
  } else if (profile.chargingProfileKind === 'Relative') {
    t.absent(schedule.startSchedule, `${prefix}.chargingSchedule.startSchedule`)
  }
}
