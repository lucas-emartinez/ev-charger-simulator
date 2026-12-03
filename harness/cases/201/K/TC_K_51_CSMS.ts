/**
 * TC_K_51_CSMS — EMS Control - Reset / release external charging limit - With ongoing transaction
 * OCPP 2.0.1 Edition 4 Part 6, printed page 792. Use case K13.
 * Before: State is EnergyTransferStarted.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_K_51_CSMS',
  title: 'EMS Control - Reset / release external charging limit - With ongoing transaction',
  profile: 'Smart Charging',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.step('1-2', 'ClearedChargingLimitRequest chargingLimitSource EMS; ClearedChargingLimitResponse', async () => {
      await t.station.send('ClearedChargingLimit', { chargingLimitSource: 'EMS' })
    })
    await t.step('3-4', 'TransactionEventRequest eventType Updated, triggerReason ChargingRateChanged; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Updated', triggerReason: 'ChargingRateChanged' })
    })
  },
})
