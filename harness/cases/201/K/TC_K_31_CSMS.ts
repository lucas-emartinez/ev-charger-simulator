/**
 * TC_K_31_CSMS — Get Charging Profile - No EvseId
 * OCPP 2.0.1 Edition 4 Part 6, printed page 780. Use case K09. Requirement K09.FR.03.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * Step 3/4 are repeated for every EVSE of the station, with tbc true as the script says.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { getChargingProfilesFlow, kCfg } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_31_CSMS',
  title: 'Get Charging Profile - No EvseId',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await getChargingProfilesFlow(t, {
      criteria: { chargingProfilePurpose: kCfg.chargingProfilePurpose },
      validate: (request) => {
        t.absent(request.evseId, 'GetChargingProfilesRequest.evseId')
        t.equal(t.get(request, 'chargingProfile.chargingProfilePurpose'), kCfg.chargingProfilePurpose, 'chargingProfile.chargingProfilePurpose')
        t.absent(t.get(request, 'chargingProfile.stackLevel'), 'chargingProfile.stackLevel')
        t.absent(t.get(request, 'chargingProfile.chargingLimitSource'), 'chargingProfile.chargingLimitSource')
        t.absent(t.get(request, 'chargingProfile.chargingProfileId'), 'chargingProfile.chargingProfileId')
      },
      reportPurpose: kCfg.chargingProfilePurpose,
      report: 'perEvse',
    })
  },
})
