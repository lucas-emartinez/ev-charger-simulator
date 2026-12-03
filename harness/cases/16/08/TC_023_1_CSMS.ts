/**
 * TC_023_1_CSMS — Start Charging Session – Authorize invalid
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.8.1, Table 136, printed page 123.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 * `<Configured Invalid IdTag>` is never registered anywhere.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_023_1_CSMS',
  title: 'Start Charging Session – Authorize invalid',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', '[EV driver presents invalid identification] Authorize.req; Authorize.conf', async () => {
      const response = await t.station.authorize(t.cfg.invalidIdTag)
      t.equal(t.get(response, 'idTagInfo.status'), 'Invalid', 'Authorize.conf idTagInfo.status')
    })
  },
})
