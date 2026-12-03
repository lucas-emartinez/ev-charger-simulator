/**
 * TC_004_1_CSMS — Regular Charging Session – Identification First
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.2.2, Table 119, printed page 108.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The scenario is the reusable state Charging (Table 195: Authorized, then Preparing,
 * StartTransaction, Charging) with its tool validations; the case adds none of its own.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_004_1_CSMS',
  title: 'Regular Charging Session – Identification First',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.step(1, 'Execute Reusable State Charging', () => t.state.reach('Charging'))
  },
})
