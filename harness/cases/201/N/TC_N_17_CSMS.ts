/**
 * TC_N_17_CSMS — Set Monitoring Level - Out of range
 * OCPP 2.0.1 Edition 4 Part 6, printed page 855. Use case N05. Requirement N05.FR.02.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * As the script says, the Test System always rejects the request (severity 4 is in range; the point is
 * that the CSMS handles the Rejected response).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_N_17_CSMS',
  title: 'Set Monitoring Level - Out of range',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'SetMonitoringLevel',
      // Manual action: "Instruct CSMS to set a monitoring level with severity = 4".
      trigger: () => t.csms.sendAction('SetMonitoringLevel', { severity: 4 }),
      validate: (request) => t.equal(request.severity, 4, 'SetMonitoringLevelRequest.severity'),
      respond: { status: 'Rejected' },
    })
  },
})
