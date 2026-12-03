/**
 * TC_045_1_CSMS — Get Diagnostics
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.16.1, Table 159, printed page 138.
 * Feature profile: FirmwareManagement. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The GetDiagnostics.req is asked for through the operator's get_diagnostics command. The tool
 * validations (Uploading, Uploaded) are the messages the Test System sends; the script has no
 * Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { getDiagnostics } from './_diagnostics.ts'

export default defineCase16({
  id: 'TC_045_1_CSMS',
  title: 'Get Diagnostics',
  profile: 'FirmwareManagement',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await getDiagnostics(t, 'Uploaded')
  },
})
