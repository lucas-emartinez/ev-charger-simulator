/**
 * TC_N_60_CSMS — Get Monitoring Report - with component criteria and list of components/variables
 * OCPP 2.0.1 Edition 4 Part 6, printed pages 849-850. Use case N02. Requirements N02.FR.05, N02.FR.10.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * Script inconsistency: the manual actions ask for (step 1) ThresholdMonitoring + Power of ChargingStation and
 * EVSE #1, and for (step 3) DeltaMonitoring + AvailabilityState of ChargingStation and EVSE #1, while the tool
 * validations list Delta + AvailabilityState for step 1, Threshold + AvailabilityState for step 3. The case
 * requests exactly what each manual action says and validates those same values; the post scenario
 * validation ("Delta monitors for AvailabilityState") matches the step 3 manual action.
 * The product has no API that lists the monitors of a station: MANUAL VALIDATION PENDING.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { monitorEntry, newRequestId, sendMonitoringReport } from './n-common.ts'

export default defineCase({
  id: 'TC_N_60_CSMS',
  title: 'Get Monitoring Report - with component criteria and list of components/variables',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    t.note('Script inconsistency: manual actions and tool validations of steps 1 and 3 disagree; each step validates what its manual action requested.')
    const station = { name: 'ChargingStation' }
    const evse = { name: 'EVSE', evse: { id: t.cfg.evseId } }
    await t.csmsCall({
      step: '1-2',
      action: 'GetMonitoringReport',
      // Manual action: "all ThresholdMonitoring and the variable Power of both ChargingStation and EVSE #1".
      trigger: () =>
        t.csms.sendAction('GetMonitoringReport', {
          requestId: newRequestId(),
          monitoringCriteria: ['ThresholdMonitoring'],
          componentVariable: [
            { component: station, variable: { name: 'Power' } },
            { component: evse, variable: { name: 'Power' } },
          ],
        }),
      validate: (request) => {
        t.equal(request.monitoringCriteria, ['ThresholdMonitoring'], 'monitoringCriteria')
        t.equal(t.get(request, 'componentVariable[0].component.name'), 'ChargingStation', 'componentVariable[0].component.name')
        t.equal(t.get(request, 'componentVariable[0].variable.name'), 'Power', 'componentVariable[0].variable.name')
        t.equal(t.get(request, 'componentVariable[1].component.name'), 'EVSE', 'componentVariable[1].component.name')
        t.equal(t.get(request, 'componentVariable[1].component.evse.id'), t.cfg.evseId, 'componentVariable[1].component.evse.id')
        t.equal(t.get(request, 'componentVariable[1].variable.name'), 'Power', 'componentVariable[1].variable.name')
      },
      respond: { status: 'EmptyResultSet' },
    })
    const second = await t.csmsCall({
      step: '3-4',
      action: 'GetMonitoringReport',
      // Manual action: "all DeltaMonitoring and the variable AvailabilityState of both ChargingStation and EVSE #1".
      trigger: () =>
        t.csms.sendAction('GetMonitoringReport', {
          requestId: newRequestId(),
          monitoringCriteria: ['DeltaMonitoring'],
          componentVariable: [
            { component: station, variable: { name: 'AvailabilityState' } },
            { component: evse, variable: { name: 'AvailabilityState' } },
          ],
        }),
      validate: (request) => {
        t.equal(request.monitoringCriteria, ['DeltaMonitoring'], 'monitoringCriteria')
        t.equal(t.get(request, 'componentVariable[0].component.name'), 'ChargingStation', 'componentVariable[0].component.name')
        t.equal(t.get(request, 'componentVariable[0].variable.name'), 'AvailabilityState', 'componentVariable[0].variable.name')
        t.equal(t.get(request, 'componentVariable[1].component.name'), 'EVSE', 'componentVariable[1].component.name')
        t.equal(t.get(request, 'componentVariable[1].component.evse.id'), t.cfg.evseId, 'componentVariable[1].component.evse.id')
        t.equal(t.get(request, 'componentVariable[1].variable.name'), 'AvailabilityState', 'componentVariable[1].variable.name')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('5-6', 'NotifyMonitoringReportRequest; CSMS sends NotifyMonitoringReportResponse', () =>
      sendMonitoringReport(t, second.payload.requestId as number, [
        monitorEntry(station, { name: 'AvailabilityState' }, 1, 'Delta', 1, 8),
        monitorEntry(evse, { name: 'AvailabilityState' }, 2, 'Delta', 1, 8),
      ]),
    )
    await t.manualValidation('Check that CSMS shows the Delta monitors for AvailabilityState for both ChargingStation and EVSE #1')
  },
})
