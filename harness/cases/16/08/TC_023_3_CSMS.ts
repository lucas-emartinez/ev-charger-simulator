/**
 * TC_023_3_CSMS — Start Charging Session – Authorize blocked
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.8.3, Table 138, printed page 124.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * Prerequisite "The Central System has an idTag in memory with status 'Blocked'": a new idTag is
 * registered as one of the operator's cards and then set to blocked (PUT /api/v1/rfid/{id}/status).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { newIdTag, registerIdTag, setIdTagStatus } from './_tokens.ts'

export default defineCase16({
  id: 'TC_023_3_CSMS',
  title: 'Start Charging Session – Authorize blocked',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const blocked = newIdTag('B')
    await registerIdTag(t, blocked, {}, 'configure an idTag with status Blocked')
    await setIdTagStatus(t, blocked, 'blocked')
    await t.step('1-2', '[EV driver presents blocked identification] Authorize.req; Authorize.conf', async () => {
      const response = await t.station.authorize(blocked)
      t.equal(t.get(response, 'idTagInfo.status'), 'Blocked', 'Authorize.conf idTagInfo.status')
    })
  },
})
