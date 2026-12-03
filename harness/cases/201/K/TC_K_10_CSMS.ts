/**
 * TC_K_10_CSMS — Set Charging Profile - TxDefaultProfile - All EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 774. Use case K01. Requirement K01.FR.31.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkLimit, checkNumberPhases, firstSchedule, kCfg, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_10_CSMS',
  title: 'Set Charging Profile - TxDefaultProfile - All EVSE',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.id') === kCfg.chargingProfileId,
      trigger: () => sendSetChargingProfile(t, profilePayload({ evseId: 0, purpose: 'TxDefaultProfile', kind: 'Absolute', limit: 6 })),
      validate: (request) => {
        const { profile, schedule, period } = firstSchedule(request)
        t.equal(request.evseId, 0, 'SetChargingProfileRequest.evseId')
        t.equal(profile.stackLevel, kCfg.stackLevel, 'chargingProfile.stackLevel')
        t.equal(profile.chargingProfilePurpose, 'TxDefaultProfile', 'chargingProfile.chargingProfilePurpose')
        t.equal(profile.chargingProfileKind, 'Absolute', 'chargingProfile.chargingProfileKind')
        t.present(schedule.startSchedule, 'chargingProfile.chargingSchedule.startSchedule')
        t.equal(schedule.chargingRateUnit, kCfg.chargingRateUnit, 'chargingProfile.chargingSchedule.chargingRateUnit')
        t.equal(period.startPeriod, 0, 'chargingProfile.chargingSchedule.chargingSchedulePeriod.startPeriod')
        t.equal(schedule.duration, kCfg.duration, 'chargingProfile.chargingSchedule.duration')
        checkLimit(t, period, 6)
        checkNumberPhases(t, period)
      },
      respond: { status: 'Accepted' },
    })
  },
})
