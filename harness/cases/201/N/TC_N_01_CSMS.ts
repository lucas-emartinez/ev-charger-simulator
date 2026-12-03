/**
 * TC_N_01_CSMS — Get Monitoring Report - with monitoringCriteria
 * OCPP 2.0.1 Edition 4 Part 6, printed page 844. Use case N02. Requirements N02.FR.05, N02.FR.10.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The official Memory State ("CSMS requests ClearVariableMonitoring ItemsPerMessage from CS") has no step
 * and no validation in the script; nothing to execute.
 * Post scenario validation "Check that CSMS shows the Threshold monitors": the product exposes no API
 * that lists the monitors of a station (it acknowledges NotifyMonitoringReport without keeping it), so it
 * is reported as MANUAL VALIDATION PENDING.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { monitorEntry, newRequestId, sendMonitoringReport } from './n-common.ts'

export default defineCase({
  id: 'TC_N_01_CSMS',
  title: 'Get Monitoring Report - with monitoringCriteria',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetMonitoringReport',
      // Manual action: "get a report of monitors for all DeltaMonitoring".
      trigger: () => t.csms.sendAction('GetMonitoringReport', { requestId: newRequestId(), monitoringCriteria: ['DeltaMonitoring'] }),
      validate: (request) => {
        t.equal(request.monitoringCriteria, ['DeltaMonitoring'], 'GetMonitoringReportRequest.monitoringCriteria')
        t.absent(request.componentVariable, 'GetMonitoringReportRequest.componentVariable')
      },
      respond: { status: 'EmptyResultSet' },
    })
    const second = await t.csmsCall({
      step: '3-4',
      action: 'GetMonitoringReport',
      // Manual action: "get a report of monitors for all ThresholdMonitoring".
      trigger: () => t.csms.sendAction('GetMonitoringReport', { requestId: newRequestId(), monitoringCriteria: ['ThresholdMonitoring'] }),
      validate: (request) => {
        t.equal(request.monitoringCriteria, ['ThresholdMonitoring'], 'GetMonitoringReportRequest.monitoringCriteria')
        t.absent(request.componentVariable, 'GetMonitoringReportRequest.componentVariable')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('5-6', 'NotifyMonitoringReportRequest; CSMS sends NotifyMonitoringReportResponse', () =>
      sendMonitoringReport(t, second.payload.requestId as number, [
        monitorEntry({ name: 'ChargingStation' }, { name: 'Power' }, 1, 'UpperThreshold', 22000, 5),
      ]),
    )
    await t.manualValidation('Check that CSMS shows the Threshold monitors')
  },
})
