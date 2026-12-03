/**
 * TC_N_47_CSMS — Get Monitoring report - Report all
 * OCPP 2.0.1 Edition 4 Part 6, printed page 874. Use case N02. Requirements N/a.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script has no manual action line: the CSMS request is provoked through the operator endpoint.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { monitorEntry, newRequestId, sendMonitoringReport } from './n-common.ts'

export default defineCase({
  id: 'TC_N_47_CSMS',
  title: 'Get Monitoring report - Report all',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetMonitoringReport',
      trigger: () => t.csms.sendAction('GetMonitoringReport', { requestId: newRequestId() }),
      validate: (request) => {
        t.absent(request.monitoringCriteria, 'GetMonitoringReportRequest.monitoringCriteria')
        t.absent(request.componentVariable, 'GetMonitoringReportRequest.componentVariable')
      },
      // Step 2: the Test System responds with a GetMonitoringReportResponse; Accepted so that the report follows.
      respond: { status: 'Accepted' },
    })
    // Steps 3-4 (repeated while tbc is true): one NotifyMonitoringReport with tbc = false.
    await t.step('3-4', 'NotifyMonitoringReportRequest; CSMS responds with NotifyMonitoringReportResponse', () =>
      sendMonitoringReport(t, call.payload.requestId as number, [
        monitorEntry({ name: 'ChargingStation' }, { name: 'Power' }, 1, 'UpperThreshold', 22000, 5),
      ]),
    )
  },
})
