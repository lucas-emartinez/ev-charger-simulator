/**
 * TC_J_01_CSMS — Clock-aligned Meter Values - No transaction ongoing
 * OCPP 2.0.1 Edition 4 Part 6, printed page 756. Use case J01. Requirement J01.FR.18.
 * Before: N/a (station Booted so the CSMS accepts its messages).
 * Step 1 every (shortened) clock-aligned interval, for evseId 0 and every EVSE, three rounds.
 * The script lists MeterValuesRequest and NotifyEventRequest(FiscalMetering) as alternatives;
 * MeterValuesRequest with context Sample.Clock is sent.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_J_01_CSMS',
  title: 'Clock-aligned Meter Values - No transaction ongoing',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const evseIds = [0, ...t.station.model.evses.map((evse) => evse.id)]
    for (let round = 1; round <= 3; round++) {
      await t.sleep(t.cfg.meterValuesIntervalMs)
      for (const evseId of evseIds) {
        await t.step('1-2', `MeterValuesRequest Sample.Clock for evseId ${evseId} (round ${round} of 3); MeterValuesResponse`, async () => {
          await t.station.send('MeterValues', { evseId, meterValue: [t.station.sampledMeterValue(evseId, 'Sample.Clock')] })
        })
      }
    }
  },
})
