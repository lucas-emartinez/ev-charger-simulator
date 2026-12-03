/**
 * TC_K_48_CSMS — EMS Control - Set / Update External Charging Limit (not on a transaction)
 * OCPP 2.0.1 Edition 4 Part 6, printed page 790. Use case K12.
 * The official "Before" is N/a; the station is Booted first so the CSMS can answer it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_K_48_CSMS',
  title: 'EMS Control - Set / Update External Charging Limit (not on a transaction)',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'NotifyChargingLimitRequest chargingLimitSource EMS; NotifyChargingLimitResponse', async () => {
      await t.station.send('NotifyChargingLimit', { chargingLimit: { chargingLimitSource: 'EMS' } })
    })
  },
})
