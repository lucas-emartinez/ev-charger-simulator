/**
 * TC_K_50_CSMS — EMS Control - Reset / release external charging limit - Without ongoing transaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 791. Use case K13.
 * The official "Before" is N/a; the station is Booted first so the CSMS can answer it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_K_50_CSMS',
  title: 'EMS Control - Reset / release external charging limit - Without ongoing transaction',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'ClearedChargingLimitRequest chargingLimitSource EMS; ClearedChargingLimitResponse', async () => {
      await t.station.send('ClearedChargingLimit', { chargingLimitSource: 'EMS' })
    })
  },
})
