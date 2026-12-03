/**
 * TC_C_38_CSMS — Clear Authorization Data in Authorization Cache - Rejected
 * OCPP 2.0.1 Edition 4 Part 6, printed page 661. Use case C11.
 * Official "Before" is N/a although the first step is a CSMS request: the station is Booted so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_C_38_CSMS',
  title: 'Clear Authorization Data in Authorization Cache - Rejected',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ClearCache',
      trigger: () => t.csms.clearCache(),
      respond: { status: 'Rejected' },
    })
  },
})
