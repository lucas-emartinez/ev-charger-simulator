/**
 * TC_K_02_CSMS — Set Charging Profile - TxProfile without ongoing transaction on the specified EVSE
 * OCPP 2.0.1 Edition 4 Part 6, printed page 767. Use case K01.
 * Prerequisite: "If the CSMS supports sending a TxProfile while there is no transaction ongoing".
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkLimit, checkNumberPhases, firstSchedule, kCfg, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_02_CSMS',
  title: 'Set Charging Profile - TxProfile without ongoing transaction on the specified EVSE',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.id') === kCfg.chargingProfileId,
      trigger: () => sendSetChargingProfile(t, profilePayload({ evseId: t.cfg.evseId, purpose: 'TxProfile', kind: 'Relative', limit: 7, startSchedule: null })),
      validate: (request) => {
        const { profile, schedule, period } = firstSchedule(request)
        t.equal(request.evseId, t.cfg.evseId, 'SetChargingProfileRequest.evseId')
        t.equal(profile.chargingProfilePurpose, 'TxProfile', 'chargingProfile.chargingProfilePurpose')
        t.equal(profile.stackLevel, kCfg.stackLevel, 'chargingProfile.stackLevel')
        t.equal(profile.chargingProfileKind, 'Relative', 'chargingProfile.chargingProfileKind')
        t.absent(schedule.startSchedule, 'chargingProfile.chargingSchedule.startSchedule')
        t.equal(schedule.chargingRateUnit, kCfg.chargingRateUnit, 'chargingProfile.chargingSchedule.chargingRateUnit')
        t.equal(period.startPeriod, 0, 'chargingProfile.chargingSchedule.chargingSchedulePeriod.startPeriod')
        checkLimit(t, period, 7)
        checkNumberPhases(t, period)
      },
      respond: { status: 'Rejected' },
    })
  },
})
