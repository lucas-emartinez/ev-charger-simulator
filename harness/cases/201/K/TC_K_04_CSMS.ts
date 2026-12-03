/**
 * TC_K_04_CSMS — Replace charging profile - With chargingProfileId
 * OCPP 2.0.1 Edition 4 Part 6, printed page 769. Use case n/a.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * The script does not name the purpose: the manual actions use TxDefaultProfile / Absolute,
 * one of the two combinations the tool validations allow.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkLimit, firstSchedule, kCfg, profilePayload, sendSetChargingProfile } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_04_CSMS',
  title: 'Replace charging profile - With chargingProfileId',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const seen: Array<Record<string, unknown>> = []
    const step = async (n: string, limit: number) => {
      await t.csmsCall({
        step: n,
        action: 'SetChargingProfile',
        match: (request) => t.get(request, 'chargingProfile.id') === kCfg.chargingProfileId,
        trigger: () => sendSetChargingProfile(t, profilePayload({ evseId: t.cfg.evseId, purpose: 'TxDefaultProfile', kind: 'Absolute', limit })),
        validate: (request) => {
          const { profile, schedule, period, periods } = firstSchedule(request)
          t.equal(period.startPeriod, 0, 'chargingProfile.chargingSchedule.chargingSchedulePeriod.startPeriod')
          checkLimit(t, period, limit, `chargingSchedulePeriod.limit (step ${n})`)
          t.equal(periods.length, 1, 'The chargingSchedule contains only one chargingSchedulePeriod')
          // Step 1/3 common validations.
          t.present(schedule.startSchedule, 'chargingProfile.chargingSchedule.startSchedule')
          t.equal(profile.stackLevel, kCfg.stackLevel, 'chargingProfile.stackLevel')
          t.oneOf(profile.chargingProfilePurpose, ['TxDefaultProfile', 'ChargingStationMaxProfile'], 'chargingProfile.chargingProfilePurpose')
          if (profile.chargingProfilePurpose === 'TxDefaultProfile') t.oneOf(profile.chargingProfileKind, ['Absolute', 'Recurring'], 'chargingProfile.chargingProfileKind')
          if (profile.chargingProfilePurpose === 'ChargingStationMaxProfile') t.equal(profile.chargingProfileKind, 'Absolute', 'chargingProfile.chargingProfileKind')
          if (profile.chargingProfileKind === 'Recurring') t.present(profile.recurrencyKind, 'chargingProfile.recurrencyKind')
          else t.absent(profile.recurrencyKind, 'chargingProfile.recurrencyKind')
          seen.push(profile)
        },
        respond: { status: 'Accepted' },
      })
    }
    await step('1-2', 8)
    await step('3-4', 6)
    await t.step('1/3', 'Same id, purpose and kind in both profiles', async () => {
      t.equal(seen[1].id, seen[0].id, 'chargingProfile.id (same id for both chargingProfiles)')
      t.equal(seen[1].chargingProfilePurpose, seen[0].chargingProfilePurpose, 'chargingProfile.chargingProfilePurpose (equal for both profiles)')
      t.equal(seen[1].chargingProfileKind, seen[0].chargingProfileKind, 'chargingProfile.chargingProfileKind (equal for both profiles)')
    })
  },
})
