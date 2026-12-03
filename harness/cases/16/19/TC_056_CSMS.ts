/**
 * TC_056_CSMS — Central Smart Charging - TxDefaultProfile
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.19.1, Table 173, printed pages 149-150.
 * Feature profile: SmartCharging. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The SetChargingProfile.req is the operator's (generic protocol-control endpoint, see
 * _smartCharging.ts) with the configured values of sc16 and a limit of 6 A.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { firstPeriod, newProfileId, profile16, sc16, setChargingProfile } from './_smartCharging.ts'

type Json = Record<string, unknown>

export default defineCase16({
  id: 'TC_056_CSMS',
  title: 'Central Smart Charging - TxDefaultProfile',
  profile: 'SmartCharging',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const chargingProfileId = newProfileId()
    await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'csChargingProfiles.chargingProfileId') === chargingProfileId,
      trigger: () => setChargingProfile(t, profile16({ connectorId: t.cfg.connectorId, chargingProfileId, purpose: 'TxDefaultProfile', kind: 'Absolute' })),
      validate: (request) => {
        const profile = request.csChargingProfiles as Json
        const schedule = (profile.chargingSchedule ?? {}) as Json
        const period = firstPeriod(profile)
        t.equal(request.connectorId, t.cfg.connectorId, 'SetChargingProfile.req connectorId')
        t.equal(profile.stackLevel, sc16.stackLevel, 'csChargingProfiles.stackLevel')
        t.equal(profile.chargingProfilePurpose, 'TxDefaultProfile', 'csChargingProfiles.chargingProfilePurpose')
        t.equal(profile.chargingProfileKind, 'Absolute', 'csChargingProfiles.chargingProfileKind')
        t.present(profile.validFrom, 'csChargingProfiles.validFrom')
        t.present(profile.validTo, 'csChargingProfiles.validTo')
        t.absent(profile.transactionId, 'csChargingProfiles.transactionId')
        t.absent(profile.recurrencyKind, 'csChargingProfiles.recurrencyKind')
        t.present(schedule.startSchedule, 'csChargingProfiles.chargingSchedule.startSchedule')
        t.equal(schedule.chargingRateUnit, sc16.chargingRateUnit, 'csChargingProfiles.chargingSchedule.chargingRateUnit')
        t.equal(schedule.duration, sc16.duration, 'csChargingProfiles.chargingSchedule.duration')
        t.equal(period.startPeriod, sc16.startPeriod, 'csChargingProfiles.chargingSchedule.chargingSchedulePeriod.startPeriod')
        t.oneOf(period.limit, [6, 6000], 'csChargingProfiles.chargingSchedule.chargingSchedulePeriod.limit')
        if (sc16.numberPhases === 3) t.oneOf(period.numberPhases, [3, undefined], 'csChargingProfiles.chargingSchedule.chargingSchedulePeriod.numberPhases')
        else t.equal(period.numberPhases, sc16.numberPhases, 'csChargingProfiles.chargingSchedule.chargingSchedulePeriod.numberPhases')
      },
      respond: { status: 'Accepted' },
    })
  },
})
