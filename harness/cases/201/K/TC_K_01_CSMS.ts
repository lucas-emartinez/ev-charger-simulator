/**
 * TC_K_01_CSMS — Set Charging Profile - TxDefaultProfile - Specific EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 766. Use case K01. Requirement K01.FR.31.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * Manual action: the operator asks the CSMS (generic protocol-control endpoint) to send the profile.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkLimit, checkNow, checkNumberPhases, firstSchedule, kCfg, profilePayload, isoNow, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_01_CSMS',
  title: 'Set Charging Profile - TxDefaultProfile - Specific EVSE',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.id') === kCfg.chargingProfileId,
      trigger: () =>
        sendSetChargingProfile(
          t,
          profilePayload({
            evseId: t.cfg.evseId,
            purpose: 'TxDefaultProfile',
            kind: 'Absolute',
            limit: 6,
            validFrom: isoNow(),
            validTo: isoNow(kCfg.scheduleDuration),
          }),
        ),
      validate: (request) => {
        const { profile, schedule, period } = firstSchedule(request)
        t.equal(request.evseId, t.cfg.evseId, 'SetChargingProfileRequest.evseId')
        t.equal(profile.stackLevel, kCfg.stackLevel, 'chargingProfile.stackLevel')
        t.equal(profile.chargingProfilePurpose, 'TxDefaultProfile', 'chargingProfile.chargingProfilePurpose')
        t.equal(profile.chargingProfileKind, 'Absolute', 'chargingProfile.chargingProfileKind')
        checkNow(t, profile.validFrom, 'chargingProfile.validFrom')
        checkNow(t, profile.validTo, 'chargingProfile.validTo', kCfg.scheduleDuration)
        checkNow(t, schedule.startSchedule, 'chargingProfile.chargingSchedule.startSchedule')
        t.equal(schedule.chargingRateUnit, kCfg.chargingRateUnit, 'chargingProfile.chargingSchedule.chargingRateUnit')
        t.equal(schedule.duration, kCfg.duration, 'chargingProfile.chargingSchedule.duration')
        t.equal(period.startPeriod, 0, 'chargingProfile.chargingSchedule.chargingSchedulePeriod.startPeriod')
        checkLimit(t, period, 6)
        checkNumberPhases(t, period)
      },
      respond: { status: 'Accepted' },
    })
  },
})
