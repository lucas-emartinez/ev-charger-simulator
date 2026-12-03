/**
 * TC_J_09_CSMS — Sampled Meter Values - EventType Updated
 * OCPP 2.0.1 Edition 4 Part 6, printed page 763. Use case J02. Requirement J02.FR.19.
 * Before: State is EnergyTransferStarted.
 * The configured sampled Meter Values interval is shortened (cfg.meterValuesIntervalMs); the
 * script only requires three periodic samples at a constant interval.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_J_09_CSMS',
  title: 'Sampled Meter Values - EventType Updated',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    // "The Test System will end the testcase after three MeterValues."
    for (let sample = 1; sample <= 3; sample++) {
      await t.sleep(t.cfg.meterValuesIntervalMs)
      t.station.addEnergy(t.cfg.evseId, t.cfg.energyPerIntervalWh)
      await t.step('1-2', `TransactionEventRequest MeterValuePeriodic / Updated with a Sample.Periodic value (${sample} of 3); TransactionEventResponse`, async () => {
        await t.station.transactionEvent({
          eventType: 'Updated',
          triggerReason: 'MeterValuePeriodic',
          meterValue: [t.station.sampledMeterValue(t.cfg.evseId, 'Sample.Periodic')],
        })
      })
    }
  },
})
