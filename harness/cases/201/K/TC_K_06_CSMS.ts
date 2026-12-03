/**
 * TC_K_06_CSMS — Clear Charging Profile - With stackLevel/purpose combination for one profile
 * OCPP 2.0.1 Edition 4 Part 6, printed page 772. Use case K10. Requirement K10.FR.02.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { kCfg } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_06_CSMS',
  title: 'Clear Charging Profile - With stackLevel/purpose combination for one profile',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ClearChargingProfile',
      trigger: () =>
        t.csms.sendAction('ClearChargingProfile', {
          chargingProfileCriteria: { chargingProfilePurpose: 'TxDefaultProfile', evseId: t.cfg.evseId, stackLevel: kCfg.stackLevel },
        }),
      validate: (request) => {
        t.equal(t.get(request, 'chargingProfileCriteria.chargingProfilePurpose'), 'TxDefaultProfile', 'chargingProfileCriteria.chargingProfilePurpose')
        t.equal(t.get(request, 'chargingProfileCriteria.stackLevel'), kCfg.stackLevel, 'chargingProfileCriteria.stackLevel')
        t.equal(t.get(request, 'chargingProfileCriteria.evseId'), t.cfg.evseId, 'chargingProfileCriteria.evseId')
        t.absent(request.chargingProfileId, 'ClearChargingProfileRequest.chargingProfileId')
      },
      respond: { status: 'Accepted' },
    })
  },
})
