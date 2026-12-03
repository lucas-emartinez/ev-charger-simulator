/**
 * TC_N_44_CSMS — Clear Monitoring - Rejected
 * OCPP 2.0.1 Edition 4 Part 6, printed page 871. Use case N06. Requirements N/a.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action line: the CSMS request is provoked through the operator endpoint.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_N_44_CSMS',
  title: 'Clear Monitoring - Rejected',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'ClearVariableMonitoring',
      trigger: () => t.csms.sendAction('ClearVariableMonitoring', { id: [1] }),
      // Step 2: clearMonitoringResult[0].status = Rejected (a monitor that cannot be cleared, e.g. hard wired).
      respond: (request) => ({ clearMonitoringResult: (request.id as number[]).map((id) => ({ id, status: 'Rejected' })) }),
    })
  },
})
