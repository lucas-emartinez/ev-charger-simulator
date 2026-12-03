/**
 * TC_E_03_CSMS — Local start transaction - Cable plugin first - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 686. Use case E02. Requirement E02.FR.02.
 * Before: State is EVConnectedPreSession.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_03_CSMS',
  title: 'Local start transaction - Cable plugin first - Success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVConnectedPreSession',
  async run(t) {
    await t.step(1, 'Execute Reusable State Authorized', () => t.state.authorized())
    await t.step(2, 'Execute Reusable State EnergyTransferStarted', () => t.state.energyTransferStarted())
  },
})
