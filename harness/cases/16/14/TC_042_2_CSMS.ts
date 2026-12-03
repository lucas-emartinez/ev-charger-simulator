/**
 * TC_042_2_CSMS — Get Local List Version (empty)
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.14.1, Table 151, printed page 132.
 * Feature profile: LocalAuthListManagement. Before: n/a (started from Booted, general
 * pre-conditions of 1.3).
 *
 * The GetLocalListVersion.req is asked for through the operator's local-auth version endpoint; the
 * Test System answers listVersion 0 as the Step 2 validation dictates. The script has no Central
 * System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { getLocalListVersion } from './_localList.ts'

export default defineCase16({
  id: 'TC_042_2_CSMS',
  title: 'Get Local List Version (empty)',
  profile: 'LocalAuthListManagement',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await getLocalListVersion(t, 0)
  },
})
