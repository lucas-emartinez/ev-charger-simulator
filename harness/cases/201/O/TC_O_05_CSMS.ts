/**
 * TC_O_05_CSMS — Clear Display Message - Unknown Key
 * OCPP 2.0.1 Edition 4 Part 6, printed page 884. Use case O05.
 * Prerequisite: the CSMS supports sending a ClearDisplayMessageRequest with an unknown id.
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { requestClearDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_05_CSMS',
  title: 'Clear Display Message - Unknown Key',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ClearDisplayMessage',
      trigger: requestClearDisplayMessage(t, 987654),
      // Tool validations: N/a
      respond: { status: 'Unknown' },
    })
  },
})
