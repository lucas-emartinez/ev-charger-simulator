/**
 * TC_J_08_CSMS — Sampled Meter Values - Context Transaction.Begin - EVSE not known
 * OCPP 2.0.1 Edition 4 Part 6, printed page 762. Use case J02. Requirement J02.FR.19.
 * Before: N/a (station Booted).
 * The transaction starts with Authorized (the EVSE is only reported when the cable is plugged
 * in the real flow); the reusable state Authorized is executed as defined in src/dsl/states.ts.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_J_08_CSMS',
  title: 'Sampled Meter Values - Context Transaction.Begin - EVSE not known',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step(1, 'Execute Reusable State Authorized', () => t.state.authorized())
    await t.step(2, 'Execute Reusable State EVConnectedPreSession with MeterValue (Transaction.Begin)', () =>
      t.state.evConnectedPreSession({ withMeterValue: true }),
    )
    // Step 3 starts from "Authorized and EVConnected" (the cable is already plugged in).
    t.state.current = 'Authorized'
    t.state.evConnected = true
    await t.step(3, 'Execute Reusable State EnergyTransferStarted', () => t.state.energyTransferStarted())
  },
})
