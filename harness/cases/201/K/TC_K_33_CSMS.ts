/**
 * TC_K_33_CSMS — Get Charging Profile - EvseId > 0 + stackLevel
 * OCPP 2.0.1 Edition 4 Part 6, printed page 782. Use case K09. Requirement K09.FR.03.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { getChargingProfilesFlow, kCfg } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_33_CSMS',
  title: 'Get Charging Profile - EvseId > 0 + stackLevel',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await getChargingProfilesFlow(t, {
      evseId: t.cfg.evseId,
      criteria: { stackLevel: kCfg.stackLevel },
      validate: (request) => {
        t.equal(request.evseId, t.cfg.evseId, 'GetChargingProfilesRequest.evseId')
        t.equal(t.get(request, 'chargingProfile.stackLevel'), kCfg.stackLevel, 'chargingProfile.stackLevel')
        t.absent(t.get(request, 'chargingProfile.chargingProfilePurpose'), 'chargingProfile.chargingProfilePurpose')
        t.absent(t.get(request, 'chargingProfile.chargingLimitSource'), 'chargingProfile.chargingLimitSource')
        t.absent(t.get(request, 'chargingProfile.chargingProfileId'), 'chargingProfile.chargingProfileId')
      },
      reportPurpose: kCfg.chargingProfilePurpose,
    })
  },
})
