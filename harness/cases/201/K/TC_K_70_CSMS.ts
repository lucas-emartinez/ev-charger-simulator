/**
 * TC_K_70_CSMS — Set Charging Profile - Multiple Profiles
 * OCPP 2.0.1 Edition 4 Part 6, printed page 801. Use case n/a.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { firstSchedule, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_70_CSMS',
  title: 'Set Charging Profile - Multiple Profiles',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const first = await t.csmsCall({
      step: '1-2',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.chargingProfilePurpose') === 'TxDefaultProfile',
      trigger: () => sendSetChargingProfile(t, profilePayload({ evseId: t.cfg.evseId, id: 1, purpose: 'TxDefaultProfile', kind: 'Absolute', limit: 8 })),
      validate: (request) => {
        const { profile, schedule } = firstSchedule(request)
        t.equal(profile.chargingProfilePurpose, 'TxDefaultProfile', 'chargingProfile.chargingProfilePurpose')
        t.oneOf(profile.chargingProfileKind, ['Absolute', 'Recurring'], 'chargingProfile.chargingProfileKind')
        t.present(schedule.startSchedule, 'chargingProfile.chargingSchedule.startSchedule')
        if (profile.chargingProfileKind === 'Recurring') t.present(profile.recurrencyKind, 'chargingProfile.recurrencyKind')
      },
      respond: { status: 'Accepted' },
    })
    await t.csmsCall({
      step: '3-4',
      action: 'SetChargingProfile',
      match: (request) => t.get(request, 'chargingProfile.chargingProfilePurpose') === 'ChargingStationMaxProfile',
      trigger: () => sendSetChargingProfile(t, profilePayload({ evseId: 0, id: 2, purpose: 'ChargingStationMaxProfile', kind: 'Absolute', limit: 16 })),
      validate: (request) => {
        const { profile, schedule } = firstSchedule(request)
        t.assert(profile.id !== (first.payload.chargingProfile as Record<string, unknown>).id, 'chargingProfile.id must differ from the chargingProfile of step 1', {
          expected: `not ${(first.payload.chargingProfile as Record<string, unknown>).id}`,
          received: profile.id,
        })
        t.equal(profile.chargingProfilePurpose, 'ChargingStationMaxProfile', 'chargingProfile.chargingProfilePurpose')
        t.equal(profile.chargingProfileKind, 'Absolute', 'chargingProfile.chargingProfileKind')
        t.present(schedule.startSchedule, 'chargingProfile.chargingSchedule.startSchedule')
      },
      respond: { status: 'Accepted' },
    })
  },
})
