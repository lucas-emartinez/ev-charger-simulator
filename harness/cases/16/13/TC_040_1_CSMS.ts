/**
 * TC_040_1_CSMS — Configuration keys - NotSupported
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.13.1, Table 148, printed page 131.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The CSMS is asked, through its operator change_configuration command, to set a key the Charge
 * Point does not know (UNSUPPORTED_KEY); the Test System answers NotSupported as the Step 2
 * validation dictates. The script has no Central System validation.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

const UNSUPPORTED_KEY = 'HarnessUnknownConfigurationKey'

export default defineCase16({
  id: 'TC_040_1_CSMS',
  title: 'Configuration keys - NotSupported',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ChangeConfiguration',
      match: (request) => request.key === UNSUPPORTED_KEY,
      trigger: () => t.csms.changeConfiguration(UNSUPPORTED_KEY, '1'),
      respond: { status: 'NotSupported' },
    })
  },
})
