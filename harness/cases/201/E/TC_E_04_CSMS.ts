/**
 * TC_E_04_CSMS — Local start transaction - Authorization first - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 687. Use case E03. Requirement E03.FR.02.
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_04_CSMS',
  title: 'Local start transaction - Authorization first - Success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step(1, 'Execute Reusable State Authorized', () => t.state.authorized())
    await t.step(2, 'Execute Reusable State EnergyTransferStarted', () => t.state.energyTransferStarted())
  },
})
