/**
 * TC_061_CSMS — Clear Authorization Data in Authorization Cache
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.3.2, Table 123, printed page 111.
 * Feature profile: Core. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * The ClearCache.req is asked for through the operator clear_cache command. The only tool
 * validation is the Charge Point's own answer (Accepted).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_061_CSMS',
  title: 'Clear Authorization Data in Authorization Cache',
  profile: 'Core',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'ClearCache',
      trigger: () => t.csms.clearCache(),
      respond: { status: 'Accepted' },
    })
    t.station.model.authCache.clear()
    if (call.command?.messageId) {
      const attempt = await t.csms.waitCommandAttempt(call.command.messageId)
      t.note(`CSMS record of the ClearCache command: ${JSON.stringify(attempt ?? null)}`)
    }
  },
})
