/**
 * Shared helpers for the block K (Smart Charging) cases. Only used by cases/201/K/*.
 *
 * The "<Configured ...>" values of Part 6 that the core `TestSystemConfig` does not carry are
 * fixed here, once, so every K case uses the same ones.
 */
import type { TestContext } from '../../../src/dsl/context.ts'
import type { QueuedCommand } from '../../../src/csms/referenceCsms.ts'
import { HarnessError } from '../../../src/station/station.ts'

type Json = Record<string, unknown>

export const kCfg = {
  chargingProfileId: 1,
  stackLevel: 1,
  chargingRateUnit: 'A',
  numberPhases: 3,
  /** `<Configured duration>` of a charging schedule, seconds. */
  duration: 3600,
  /** `<Configured Charging Schedule Duration>`, seconds (validTo = now + this). */
  scheduleDuration: 3600,
  recurrencyKind: 'Daily',
  chargingProfilePurpose: 'TxDefaultProfile',
  chargingLimitSource: 'CSO',
  /** Composite schedule duration of TC_K_43/44. */
  compositeDuration: 300,
}

export function isoNow(offsetSeconds = 0): string {
  return new Date(Date.now() + offsetSeconds * 1000).toISOString()
}

/** Payload of the "Manual Action" of the SetChargingProfile scripts (the operator writes it). */
export function profilePayload(options: {
  evseId: number
  id?: number
  stackLevel?: number
  purpose: string
  kind: string
  limit: number
  recurrencyKind?: string
  transactionId?: string
  validFrom?: string
  validTo?: string
  startSchedule?: string | null
  duration?: number | null
  scheduleId?: number
}): Json {
  const startSchedule = options.startSchedule === undefined ? isoNow() : options.startSchedule
  const duration = options.duration === undefined ? kCfg.duration : options.duration
  return {
    evseId: options.evseId,
    chargingProfile: {
      id: options.id ?? kCfg.chargingProfileId,
      stackLevel: options.stackLevel ?? kCfg.stackLevel,
      chargingProfilePurpose: options.purpose,
      chargingProfileKind: options.kind,
      ...(options.recurrencyKind ? { recurrencyKind: options.recurrencyKind } : {}),
      ...(options.transactionId ? { transactionId: options.transactionId } : {}),
      ...(options.validFrom ? { validFrom: options.validFrom } : {}),
      ...(options.validTo ? { validTo: options.validTo } : {}),
      chargingSchedule: [
        {
          id: options.scheduleId ?? 1,
          ...(startSchedule ? { startSchedule } : {}),
          ...(duration !== null ? { duration } : {}),
          chargingRateUnit: kCfg.chargingRateUnit,
          chargingSchedulePeriod: [{ startPeriod: 0, limit: options.limit, numberPhases: kCfg.numberPhases }],
        },
      ],
    },
  }
}

export function sendSetChargingProfile(t: TestContext, payload: Json): Promise<QueuedCommand> {
  return t.csms.sendAction('SetChargingProfile', payload)
}

/** First charging schedule and its first period of a SetChargingProfileRequest. */
export function firstSchedule(request: Json): { profile: Json; schedule: Json; period: Json; periods: Json[] } {
  const profile = request.chargingProfile as Json
  const schedule = ((profile?.chargingSchedule as Json[] | undefined) ?? [])[0] ?? {}
  const periods = (schedule.chargingSchedulePeriod as Json[] | undefined) ?? []
  return { profile, schedule, period: periods[0] ?? {}, periods }
}

/**
 * "chargingSchedulePeriod.numberPhases <Configured numberPhases> where it is not 3 OR
 * <Configured numberPhases> or <omit> where it is 3".
 */
export function checkNumberPhases(t: TestContext, period: Json): void {
  if (kCfg.numberPhases === 3) t.oneOf(period.numberPhases, [kCfg.numberPhases, undefined], 'chargingProfile.chargingSchedule.chargingSchedulePeriod.numberPhases')
  else t.equal(period.numberPhases, kCfg.numberPhases, 'chargingProfile.chargingSchedule.chargingSchedulePeriod.numberPhases')
}

/** `value` is "now" (+ offset) within a tolerance, as the scripts' "now" / "now + <duration>". */
export function checkNow(t: TestContext, value: unknown, field: string, offsetSeconds = 0, toleranceSeconds = 120): void {
  const parsed = typeof value === 'string' ? Date.parse(value) : NaN
  const expected = Date.now() + offsetSeconds * 1000
  t.assert(Number.isFinite(parsed) && Math.abs(parsed - expected) <= toleranceSeconds * 1000, `${field} must be now${offsetSeconds ? ` + ${offsetSeconds} s` : ''}`, {
    expected: new Date(expected).toISOString(),
    received: value,
  })
}

/** limit "x A or y W" as printed in the scripts, e.g. `limitOneOf(t, period, 6)` means 6.0 or 6000.0. */
export function checkLimit(t: TestContext, period: Json, amps: number, field = 'chargingProfile.chargingSchedule.chargingSchedulePeriod.limit'): void {
  t.oneOf(period.limit, [amps, amps * 1000], field)
}

/**
 * "Memory State" of K05: the Test System has a profile installed, the CSMS asked for the
 * installed profiles and the Test System reported them. The profile is part of the Test
 * System's own state (it is not something the CSMS did).
 */
export async function reportedProfileMemoryState(t: TestContext, profile: { id: number; stackLevel: number; purpose: string; evseId: number }): Promise<void> {
  const chargingProfile = {
    id: profile.id,
    stackLevel: profile.stackLevel,
    chargingProfilePurpose: profile.purpose,
    chargingProfileKind: 'Absolute',
    chargingSchedule: [
      {
        id: 1,
        startSchedule: isoNow(),
        duration: kCfg.duration,
        chargingRateUnit: kCfg.chargingRateUnit,
        chargingSchedulePeriod: [{ startPeriod: 0, limit: 8, numberPhases: kCfg.numberPhases }],
      },
    ],
  }
  t.station.model.chargingProfiles.push({ evseId: profile.evseId, source: 'CSO', profile: chargingProfile as never })
  const requestId = Math.floor(Math.random() * 1_000_000) + 1
  await t.csmsCall({
    step: 'Memory.1-2',
    action: 'GetChargingProfiles',
    trigger: () => t.csms.sendAction('GetChargingProfiles', { requestId, evseId: profile.evseId, chargingProfile: { chargingProfilePurpose: profile.purpose } }),
    respond: { status: 'Accepted' },
  })
  await t.step('Memory.3-4', 'Test System sends ReportChargingProfilesRequest; CSMS responds with ReportChargingProfilesResponse', async () => {
    await t.station.send('ReportChargingProfiles', {
      requestId,
      chargingLimitSource: 'CSO',
      evseId: profile.evseId,
      chargingProfile: [chargingProfile],
      tbc: false,
    })
  })
}

/** Configured values of the mock EV (ISO 15118) used by the load-leveling scripts. */
export const mockEv = {
  requestedEnergyTransfer: 'AC_three_phase',
  maxScheduleTuples: 3,
  acChargingParameters: { energyAmount: 20000, evMinCurrent: 6, evMaxCurrent: 32, evMaxVoltage: 230 },
}

export function chargingNeeds(): Json {
  return {
    requestedEnergyTransfer: mockEv.requestedEnergyTransfer,
    acChargingParameters: mockEv.acChargingParameters,
  }
}

/** Reusable state ISO15118SmartCharging, now in the core (src/dsl/states.ts). */
export async function iso15118SmartCharging(t: TestContext, label = 'ISO15118SmartCharging'): Promise<{ transactionId: string; profile: Json; scheduleRequest: Json }> {
  const result = await t.state.iso15118SmartCharging(label)
  return { transactionId: result.transactionId, profile: result.profile, scheduleRequest: result.schedule }
}

/** NotifyEVChargingScheduleRequest echoing a CSMS profile (or a schedule that exceeds it). */
export async function notifyEvSchedule(t: TestContext, profile: Json, expectedStatus: 'Accepted' | 'Rejected', exceed = false): Promise<Json> {
  const source = ((profile.chargingSchedule as Json[]) ?? [])[0] ?? {}
  const periods = ((source.chargingSchedulePeriod as Json[]) ?? []).map((period) => ({
    ...period,
    limit: exceed ? Number(period.limit) * 2 + 1 : period.limit,
  }))
  const chargingSchedule = { ...source, chargingSchedulePeriod: periods }
  const request = {
    timeBase: isoNow(),
    evseId: t.cfg.evseId,
    chargingSchedule,
  }
  const response = await t.station.send('NotifyEVChargingSchedule', request)
  t.equal(response.status, expectedStatus, 'NotifyEVChargingScheduleResponse.status')
  return request
}

/**
 * Steps 1-4 of the TC_K_29..K_36 / K_52 scripts: the operator asks the CSMS for the installed
 * charging profiles (the CSMS sends GetChargingProfiles, the Test System answers Accepted),
 * then the Test System reports profiles (ReportChargingProfiles) and the CSMS acknowledges.
 */
export async function getChargingProfilesFlow(
  t: TestContext,
  options: {
    evseId?: number
    criteria: Json
    validate: (request: Json) => void
    /** Purpose of the profile the Test System reports. */
    reportPurpose: string
    /** 'perEvse' reports once per EVSE with tbc=true (TC_K_31); default is a single report. */
    report?: 'single' | 'perEvse'
    reportEvseId?: number
    /** Use the id the CSMS sent (TC_K_32) for the reported profile. */
    reportProfileId?: number
    reportStackLevel?: number
    reportLimitSource?: string
  },
): Promise<void> {
  const requestId = Math.floor(Math.random() * 1_000_000) + 1
  const call = await t.csmsCall({
    step: '1-2',
    action: 'GetChargingProfiles',
    trigger: () =>
      t.csms.sendAction('GetChargingProfiles', {
        requestId,
        ...(options.evseId !== undefined ? { evseId: options.evseId } : {}),
        chargingProfile: options.criteria,
      }),
    validate: options.validate,
    respond: { status: 'Accepted' },
  })
  const received = call.payload.requestId as number
  const profile = (evseId: number) => ({
    id: options.reportProfileId ?? kCfg.chargingProfileId + evseId,
    stackLevel: options.reportStackLevel ?? kCfg.stackLevel,
    chargingProfilePurpose: options.reportPurpose,
    chargingProfileKind: 'Absolute',
    chargingSchedule: [
      {
        id: 1,
        startSchedule: isoNow(),
        duration: kCfg.duration,
        chargingRateUnit: kCfg.chargingRateUnit,
        chargingSchedulePeriod: [{ startPeriod: 0, limit: 8, numberPhases: kCfg.numberPhases }],
      },
    ],
  })
  if (options.report === 'perEvse') {
    for (const evse of t.station.model.evses) {
      await t.step('3-4', `ReportChargingProfilesRequest for EVSE ${evse.id} (tbc true); ReportChargingProfilesResponse`, async () => {
        await t.station.send('ReportChargingProfiles', {
          requestId: received,
          chargingLimitSource: options.reportLimitSource ?? kCfg.chargingLimitSource,
          evseId: evse.id,
          chargingProfile: [profile(evse.id)],
          tbc: true,
        })
      })
    }
    return
  }
  const evseId = options.reportEvseId ?? options.evseId ?? t.cfg.evseId
  await t.step('3-4', 'ReportChargingProfilesRequest with the received requestId; ReportChargingProfilesResponse', async () => {
    await t.station.send('ReportChargingProfiles', {
      requestId: received,
      chargingLimitSource: options.reportLimitSource ?? kCfg.chargingLimitSource,
      evseId,
      chargingProfile: [profile(evseId)],
      tbc: false,
    })
  })
}

/** "State is Authorized AND EVConnectedPreSession" of the K15..K17 scripts (in that order). */
export async function authorizedAndConnected(t: TestContext): Promise<void> {
  // `before: 'Authorized'` already ran the Authorized state; plug the cable in.
  await t.state.evConnectedPreSession()
}

/**
 * NotifyEVChargingNeedsRequest of the mock EV (step "needs") and the TxProfile the CSMS
 * answers with. Used by K_55/K_57/K_59. `labels` are the official step numbers.
 */
export async function needsThenProfile(
  t: TestContext,
  transactionId: string,
  labels: { needs: string; profile: string },
  options: { allowProcessing: boolean },
): Promise<Json> {
  await enableEnergyPolicy(t)
  const profileCall = t.station.expectCall('SetChargingProfile', {
    step: labels.profile,
    match: (request) => (request.chargingProfile as Json | undefined)?.chargingProfilePurpose === 'TxProfile',
    validate: (request) => {
      t.equal(request.evseId, t.cfg.evseId, 'SetChargingProfileRequest.evseId')
      t.equal((request.chargingProfile as Json).chargingProfilePurpose, 'TxProfile', 'chargingProfilePurpose')
      t.equal((request.chargingProfile as Json).transactionId, transactionId, 'transactionId')
    },
    respond: { status: 'Accepted' },
    // "If NotifyEVChargingNeedsResponseStatus was Processing, the Test System will wait 60 seconds for the request".
    timeoutMs: options.allowProcessing ? 60_000 : 15_000,
  })
  profileCall.catch(() => undefined)
  await t.step(labels.needs, 'NotifyEVChargingNeedsRequest (mock EV needs); NotifyEVChargingNeedsResponse', async () => {
    const response = await t.station.send('NotifyEVChargingNeeds', {
      evseId: t.cfg.evseId,
      maxScheduleTuples: mockEv.maxScheduleTuples,
      chargingNeeds: chargingNeeds(),
    })
    if (options.allowProcessing) t.oneOf(response.status, ['Accepted', 'Processing'], 'NotifyEVChargingNeedsResponse.status')
    else t.equal(response.status, 'Accepted', 'NotifyEVChargingNeedsResponse.status')
  })
  const call = await profileCall
  return call.payload.chargingProfile as Json
}

const configured = new WeakSet<TestContext>()

/**
 * Environment configuration, not a script step: the product only plans for an EV when the
 * operator has enabled the station's energy policy (PUT /smart-charging/chargers/{id}/energy-policy). Without
 * it NotifyEVChargingNeeds is answered Rejected / NotConfigured. The policy is enabled through
 * the real REST API, once per case, before the first NotifyEVChargingNeedsRequest.
 */
export async function enableEnergyPolicy(t: TestContext): Promise<void> {
  if (configured.has(t)) return
  configured.add(t)
  await t.csms.enableEnergyPolicy(t.cfg.connectorId)
  t.note('Environment: the operator enabled the energy policy of the station (PUT /smart-charging/chargers/{id}/energy-policy); without it the CSMS answers NotifyEVChargingNeeds Rejected/NotConfigured.')
}
