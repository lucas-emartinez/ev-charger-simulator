/**
 * TC_040_2_CSMS — Configuration keys - Invalid value
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.13.2, Table 149, printed page 131.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked, through its operator change_configuration command, to set
 * MeterValueSampleInterval (the key the Step 1 validation requires) to a value that is not an
 * integer; the Test System answers Rejected as the Step 2 validation dictates.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_040_2_CSMS',
  title: 'Configuration keys - Invalid value',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeConfiguration',
      match: (request) => request.key === 'MeterValueSampleInterval',
      trigger: () => t.csms.changeConfiguration('MeterValueSampleInterval', 'invalid'),
      validate: (request) => t.equal(request.key, 'MeterValueSampleInterval', 'ChangeConfiguration.req key'),
      respond: { status: 'Rejected' },
    })
  },
})
