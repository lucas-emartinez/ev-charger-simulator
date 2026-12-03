/**
 * TC_K_19_CSMS — Set Charging Profile - ChargingProfileKind is Recurring
 * OCPP 2.0.1 Edition 4 Part 6, printed page 777. Use case K01.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { firstSchedule, kCfg, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_19_CSMS',
  title: 'Set Charging Profile - ChargingProfileKind is Recurring',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.id') === kCfg.chargingProfileId,
      trigger: () => sendSetChargingProfile(t, profilePayload({ evseId: t.cfg.evseId, purpose: 'TxDefaultProfile', kind: 'Recurring', recurrencyKind: kCfg.recurrencyKind, limit: 6 })),
      validate: (request) => {
        const { profile, period } = firstSchedule(request)
        t.equal(request.evseId, t.cfg.evseId, 'SetChargingProfileRequest.evseId')
        t.equal(profile.stackLevel, kCfg.stackLevel, 'chargingProfile.stackLevel')
        t.equal(profile.chargingProfilePurpose, 'TxDefaultProfile', 'chargingProfile.chargingProfilePurpose')
        t.equal(period.startPeriod, 0, 'chargingProfile.chargingSchedule.chargingSchedulePeriod.startPeriod')
        t.equal(profile.chargingProfileKind, 'Recurring', 'chargingProfile.chargingProfileKind')
        t.equal(profile.recurrencyKind, kCfg.recurrencyKind, 'chargingProfile.recurrencyKind')
      },
      respond: { status: 'Accepted' },
    })
  },
})
