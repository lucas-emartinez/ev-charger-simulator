/**
 * TC_K_05_CSMS — Clear Charging Profile - With chargingProfileId
 * OCPP 2.0.1 Edition 4 Part 6, printed page 771. Use case K10. Requirement K10.FR.02.
 * Memory State: the CSMS sent GetChargingProfiles and the Test System reported a profile.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { kCfg, reportedProfileMemoryState } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_05_CSMS',
  title: 'Clear Charging Profile - With chargingProfileId',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const profileId = 11
    await reportedProfileMemoryState(t, { id: profileId, stackLevel: kCfg.stackLevel, purpose: 'ChargingStationMaxProfile', evseId: 0 })
    await t.csmsCall({
      step: '1-2',
      action: 'ClearChargingProfile',
      trigger: () => t.csms.sendAction('ClearChargingProfile', { chargingProfileId: profileId }),
      validate: (request) => {
        t.equal(request.chargingProfileId, profileId, 'ClearChargingProfileRequest.chargingProfileId')
        t.absent(request.chargingProfileCriteria, 'ClearChargingProfileRequest.chargingProfileCriteria')
      },
      respond: { status: 'Accepted' },
    })
  },
})
