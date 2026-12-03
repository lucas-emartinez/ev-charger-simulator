/**
 * TC_K_52_CSMS — EMS Control - Set / Update External Charging Limit (not on a transaction) - ChargingStationExternalConstraints in report
 * OCPP 2.0.1 Edition 4 Part 6, printed page 793. Use case K12.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 * The script gives no criteria for step 1 and no tool validations; the operator asks for the
 * ChargingStationExternalConstraints profiles and the Test System reports one with source EMS.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { getChargingProfilesFlow } from './_helpers.ts'

export default defineCase({
  id: 'TC_K_52_CSMS',
  title: 'EMS Control - Set / Update External Charging Limit (not on a transaction) - ChargingStationExternalConstraints in report',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await getChargingProfilesFlow(t, {
      criteria: { chargingProfilePurpose: 'ChargingStationExternalConstraints' },
      validate: () => undefined,
      reportPurpose: 'ChargingStationExternalConstraints',
      reportLimitSource: 'EMS',
      reportEvseId: 0,
    })
  },
})
