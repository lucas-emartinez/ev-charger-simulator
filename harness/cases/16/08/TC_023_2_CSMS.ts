/**
 * TC_023_2_CSMS — Start Charging Session – Authorize expired
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.8.2, Table 137, printed page 123.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * Prerequisite "The Central System has an idTag in memory with status 'Expired'": a new idTag is
 * registered as one of the operator's cards with an end of validity one day in the past
 * (POST /api/v1/rfid valid_until).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { newIdTag, registerIdTag } from './_tokens.ts'

export default defineCase16({
  id: 'TC_023_2_CSMS',
  title: 'Start Charging Session – Authorize expired',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const expired = newIdTag('E')
    await registerIdTag(t, expired, { valid_until: new Date(Date.now() - 86_400_000).toISOString() }, 'configure an idTag with status Expired')
    await t.step('1-2', '[EV driver presents expired identification] Authorize.req; Authorize.conf', async () => {
      const response = await t.station.authorize(expired)
      t.equal(t.get(response, 'idTagInfo.status'), 'Expired', 'Authorize.conf idTagInfo.status')
    })
  },
})
