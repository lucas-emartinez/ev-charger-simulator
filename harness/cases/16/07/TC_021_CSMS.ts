/**
 * TC_021_CSMS — Change/set Configuration
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.7.3, Table 135, printed page 122.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked, through its operator change_configuration command, to set
 * MeterValueSampleInterval to 60 (the values the Step 1 validation requires).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_021_CSMS',
  title: 'Change/set Configuration',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeConfiguration',
      match: (request) => request.key === 'MeterValueSampleInterval',
      trigger: () => t.csms.changeConfiguration('MeterValueSampleInterval', '60'),
      validate: (request) => {
        t.equal(request.key, 'MeterValueSampleInterval', 'ChangeConfiguration.req key')
        t.equal(request.value, '60', 'ChangeConfiguration.req value')
      },
      respond: { status: 'Accepted' },
    })
  },
})
