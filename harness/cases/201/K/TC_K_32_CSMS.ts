/**
 * TC_K_32_CSMS — Get Charging Profile - chargingProfileId
 * OCPP 2.0.1 Edition 4 Part 6, printed page 781. Use case K09. Requirement K09.FR.03.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * The "<Received chargingProfileId>" is the id the operator asks for; the reported profile carries it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { getChargingProfilesFlow, kCfg } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_32_CSMS',
  title: 'Get Charging Profile - chargingProfileId',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await getChargingProfilesFlow(t, {
      criteria: { chargingProfileId: [kCfg.chargingProfileId] },
      reportProfileId: kCfg.chargingProfileId,
      validate: (request) => {
        t.absent(request.evseId, 'GetChargingProfilesRequest.evseId')
        t.absent(t.get(request, 'chargingProfile.chargingProfilePurpose'), 'chargingProfile.chargingProfilePurpose')
        t.absent(t.get(request, 'chargingProfile.stackLevel'), 'chargingProfile.stackLevel')
        t.absent(t.get(request, 'chargingProfile.chargingLimitSource'), 'chargingProfile.chargingLimitSource')
        t.equal(t.get(request, 'chargingProfile.chargingProfileId'), [kCfg.chargingProfileId], 'chargingProfile.chargingProfileId')
      },
      reportPurpose: kCfg.chargingProfilePurpose,
      reportEvseId: t.cfg.evseId,
    })
  },
})
