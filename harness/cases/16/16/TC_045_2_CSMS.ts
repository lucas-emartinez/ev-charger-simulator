/**
 * TC_045_2_CSMS — Get Diagnostics - Upload Failed
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.16.2, Table 160, printed page 139.
 * Feature profile: FirmwareManagement. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The GetDiagnostics.req is asked for through the operator's get_diagnostics command. The tool
 * validations (Uploading, UploadFailed) are the messages the Test System sends; the script has no
 * Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { getDiagnostics } from './_diagnostics.ts'

export default defineCase16({
  id: 'TC_045_2_CSMS',
  title: 'Get Diagnostics - Upload Failed',
  profile: 'FirmwareManagement',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await getDiagnostics(t, 'UploadFailed')
  },
})
