/**
 * TC_J_02_CSMS — Clock-aligned Meter Values - Transaction ongoing
 * OCPP 2.0.1 Edition 4 Part 6, printed page 757. Use case J01. Requirement J01.FR.18.
 * Before: State is EnergyTransferStarted for <Configured evseId>.
 * Every (shortened) clock-aligned interval until the transaction duration is reached: step 1
 * MeterValuesRequest for evseId 0 and the idle EVSEs (here: none besides the one charging
 * unless the station has more), step 3 TransactionEventRequest MeterValueClock / Updated.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_J_02_CSMS',
  title: 'Clock-aligned Meter Values - Transaction ongoing',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    const idleEvseIds = [0, ...t.station.model.evses.map((evse) => evse.id).filter((id) => id !== t.cfg.evseId)]
    const rounds = Math.max(1, Math.floor(t.cfg.transactionDurationMs / t.cfg.meterValuesIntervalMs))
    for (let round = 1; round <= rounds; round++) {
      await t.sleep(t.cfg.meterValuesIntervalMs)
      for (const evseId of idleEvseIds) {
        await t.step('1-2', `MeterValuesRequest Sample.Clock for evseId ${evseId}; MeterValuesResponse`, async () => {
          await t.station.send('MeterValues', { evseId, meterValue: [t.station.sampledMeterValue(evseId, 'Sample.Clock')] })
        })
      }
      t.station.addEnergy(t.cfg.evseId, t.cfg.energyPerIntervalWh)
      await t.step('3-4', `TransactionEventRequest MeterValueClock / Updated with Sample.Clock (round ${round} of ${rounds}); TransactionEventResponse`, async () => {
        await t.station.transactionEvent({
          eventType: 'Updated',
          triggerReason: 'MeterValueClock',
          meterValue: [t.station.sampledMeterValue(t.cfg.evseId, 'Sample.Clock')],
        })
      })
    }
  },
})
