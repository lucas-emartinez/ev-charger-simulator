/**
 * TC_K_29_CSMS — Get Charging Profile - EvseId 0
 * OCPP 2.0.1 Edition 4 Part 6, printed page 778. Use case K09. Requirement K09.FR.03.
 * Reusable State: EnergyTransferStarted (State is EnergyTransferStarted).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { getChargingProfilesFlow, kCfg } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_29_CSMS',
  title: 'Get Charging Profile - EvseId 0',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await getChargingProfilesFlow(t, {
      evseId: 0,
      criteria: { chargingProfilePurpose: kCfg.chargingProfilePurpose },
      reportEvseId: 0,
      validate: (request) => {
        t.equal(request.evseId, 0, 'GetChargingProfilesRequest.evseId')
        t.equal(t.get(request, 'chargingProfile.chargingProfilePurpose'), kCfg.chargingProfilePurpose, 'chargingProfile.chargingProfilePurpose')
        t.absent(t.get(request, 'chargingProfile.stackLevel'), 'chargingProfile.stackLevel')
        t.absent(t.get(request, 'chargingProfile.chargingLimitSource'), 'chargingProfile.chargingLimitSource')
        t.absent(t.get(request, 'chargingProfile.chargingProfileId'), 'chargingProfile.chargingProfileId')
      },
      reportPurpose: kCfg.chargingProfilePurpose,
    })
  },
})
