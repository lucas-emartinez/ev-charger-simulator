/**
 * TC_N_03_CSMS — Get Monitoring Report - with component criteria and component/variable
 * OCPP 2.0.1 Edition 4 Part 6, printed pages 847-848. Use case N02. Requirements N02.FR.05, N02.FR.10.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * Post scenario validation "Check that CSMS shows the Threshold monitors for Power for ChargingStation": the
 * product has no API that lists the monitors of a station, so it is reported as MANUAL VALIDATION PENDING.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { monitorEntry, newRequestId, sendMonitoringReport } from './n-common.ts'

export default defineCase({
  id: 'TC_N_03_CSMS',
  title: 'Get Monitoring Report - with component criteria and component/variable',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetMonitoringReport',
      // Manual action: "all DeltaMonitoring and the variable AvailabilityState for EVSE #1".
      trigger: () =>
        t.csms.sendAction('GetMonitoringReport', {
          requestId: newRequestId(),
          monitoringCriteria: ['DeltaMonitoring'],
          componentVariable: [{ component: { name: 'EVSE', evse: { id: t.cfg.evseId } }, variable: { name: 'AvailabilityState' } }],
        }),
      validate: (request) => {
        t.equal(request.monitoringCriteria, ['DeltaMonitoring'], 'monitoringCriteria')
        t.equal(t.get(request, 'componentVariable[0].component.name'), 'EVSE', 'componentVariable[0].component.name')
        t.equal(t.get(request, 'componentVariable[0].component.evse.id'), t.cfg.evseId, 'componentVariable[0].component.evse.id')
        t.equal(t.get(request, 'componentVariable[0].variable.name'), 'AvailabilityState', 'componentVariable[0].variable.name')
      },
      respond: { status: 'EmptyResultSet' },
    })
    const second = await t.csmsCall({
      step: '3-4',
      action: 'GetMonitoringReport',
      // Manual action: "all ThresholdMonitoring and the variable Power of ChargingStation".
      trigger: () =>
        t.csms.sendAction('GetMonitoringReport', {
          requestId: newRequestId(),
          monitoringCriteria: ['ThresholdMonitoring'],
          componentVariable: [{ component: { name: 'ChargingStation' }, variable: { name: 'Power' } }],
        }),
      validate: (request) => {
        t.equal(request.monitoringCriteria, ['ThresholdMonitoring'], 'monitoringCriteria')
        t.equal(t.get(request, 'componentVariable[0].component.name'), 'ChargingStation', 'componentVariable[0].component.name')
        t.equal(t.get(request, 'componentVariable[0].variable.name'), 'Power', 'componentVariable[0].variable.name')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('5-6', 'NotifyMonitoringReportRequest; CSMS sends NotifyMonitoringReportResponse', () =>
      sendMonitoringReport(t, second.payload.requestId as number, [
        monitorEntry({ name: 'ChargingStation' }, { name: 'Power' }, 1, 'UpperThreshold', 22000, 5),
      ]),
    )
    await t.manualValidation('Check that CSMS shows the Threshold monitors for Power for ChargingStation')
  },
})
