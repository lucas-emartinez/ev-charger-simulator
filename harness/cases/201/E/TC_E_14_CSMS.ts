/**
 * TC_E_14_CSMS — Stop transaction options - EVDisconnected - Charging Station side
 * OCPP 2.0.1 Edition 4 Part 6, printed page 689. Use case E06(S2).
 * Before: State is EVConnectedPostSession.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_14_CSMS',
  title: 'Stop transaction options - EVDisconnected - Charging Station side',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EVConnectedPostSession',
  async run(t) {
    await t.step(1, 'Execute Reusable State EVDisconnected', () => t.state.evDisconnected())
  },
})
