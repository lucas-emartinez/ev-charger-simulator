/**
 * TC_K_03_CSMS — Set Charging Profile - ChargingStationMaxProfile
 * OCPP 2.0.1 Edition 4 Part 6, printed page 768. Use case K01. Requirements K01.FR.31, K01.FR.38.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkLimit, checkNumberPhases, firstSchedule, kCfg, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_03_CSMS',
  title: 'Set Charging Profile - ChargingStationMaxProfile',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.id') === kCfg.chargingProfileId,
      trigger: () => sendSetChargingProfile(t, profilePayload({ evseId: 0, purpose: 'ChargingStationMaxProfile', kind: 'Absolute', limit: 8 })),
      validate: (request) => {
        const { profile, schedule, period } = firstSchedule(request)
        t.equal(request.evseId, 0, 'SetChargingProfileRequest.evseId')
        t.equal(profile.stackLevel, kCfg.stackLevel, 'chargingProfile.stackLevel')
        t.equal(profile.chargingProfilePurpose, 'ChargingStationMaxProfile', 'chargingProfile.chargingProfilePurpose')
        t.equal(profile.chargingProfileKind, 'Absolute', 'chargingProfile.chargingProfileKind')
        t.equal(schedule.chargingRateUnit, kCfg.chargingRateUnit, 'chargingProfile.chargingSchedule.chargingRateUnit')
        t.equal(schedule.duration, kCfg.duration, 'chargingProfile.chargingSchedule.duration')
        t.equal(period.startPeriod, 0, 'chargingProfile.chargingSchedule.chargingSchedulePeriod.startPeriod')
        checkLimit(t, period, 8)
        checkNumberPhases(t, period)
        t.present(schedule.startSchedule, 'chargingProfile.chargingSchedule.startSchedule')
      },
      respond: { status: 'Accepted' },
    })
  },
})
