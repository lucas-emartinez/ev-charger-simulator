/**
 * TC_N_02_CSMS — Get Monitoring Report - with component/variable
 * OCPP 2.0.1 Edition 4 Part 6, printed pages 845-846. Use case N02. Requirements N02.FR.05, N02.FR.10.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * Script inconsistency: the step 3 validations address componentVariable[1], but the manual action of step 3
 * requests a single variable (AvailabilityState of EVSE #1), so the request has one element, at index 0.
 * The case requests what the manual action says and validates those fields on that element.
 * Post scenario validation "Check that CSMS shows the monitor for AvailabilityState for EVSE #1": the product
 * has no API that lists the monitors of a station, so it is reported as MANUAL VALIDATION PENDING.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { monitorEntry, newRequestId, sendMonitoringReport } from './n-common.ts'

export default defineCase({
  id: 'TC_N_02_CSMS',
  title: 'Get Monitoring Report - with component/variable',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetMonitoringReport',
      // Manual action: "the variable Power of ChargingStation".
      trigger: () =>
        t.csms.sendAction('GetMonitoringReport', {
          requestId: newRequestId(),
          componentVariable: [{ component: { name: 'ChargingStation' }, variable: { name: 'Power' } }],
        }),
      validate: (request) => {
        t.equal(t.get(request, 'componentVariable[0].component.name'), 'ChargingStation', 'componentVariable[0].component.name')
        t.absent(t.get(request, 'componentVariable[0].component.instance'), 'componentVariable[0].component.instance')
        t.equal(t.get(request, 'componentVariable[0].variable.name'), 'Power', 'componentVariable[0].variable.name')
        t.absent(t.get(request, 'componentVariable[0].variable.instance'), 'componentVariable[0].variable.instance')
        t.absent(request.monitoringCriteria, 'monitoringCriteria')
      },
      respond: { status: 'EmptyResultSet' },
    })
    t.note('Script inconsistency: step 3 validations use componentVariable[1] while the manual action requests a single variable; validated at index 0.')
    const second = await t.csmsCall({
      step: '3-4',
      action: 'GetMonitoringReport',
      // Manual action: "the variable AvailabilityState of EVSE #1".
      trigger: () =>
        t.csms.sendAction('GetMonitoringReport', {
          requestId: newRequestId(),
          componentVariable: [{ component: { name: 'EVSE', evse: { id: 1 } }, variable: { name: 'AvailabilityState' } }],
        }),
      validate: (request) => {
        t.equal(t.get(request, 'componentVariable[0].component.name'), 'EVSE', 'componentVariable.component.name')
        t.absent(t.get(request, 'componentVariable[0].component.instance'), 'componentVariable.component.instance')
        t.equal(t.get(request, 'componentVariable[0].component.evse.id'), 1, 'componentVariable.component.evse.id')
        t.equal(t.get(request, 'componentVariable[0].variable.name'), 'AvailabilityState', 'componentVariable.variable.name')
        t.absent(t.get(request, 'componentVariable[0].variable.instance'), 'componentVariable.variable.instance')
        t.absent(request.monitoringCriteria, 'monitoringCriteria')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('5-6', 'NotifyMonitoringReportRequest; CSMS sends NotifyMonitoringReportResponse', () =>
      sendMonitoringReport(t, second.payload.requestId as number, [
        monitorEntry({ name: 'EVSE', evse: { id: 1 } }, { name: 'AvailabilityState' }, 1, 'Delta', 1, 8),
      ]),
    )
    await t.manualValidation('Check that CSMS shows the monitor for AvailabilityState for EVSE #1')
  },
})
