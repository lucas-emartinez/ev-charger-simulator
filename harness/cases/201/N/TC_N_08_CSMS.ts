/**
 * TC_N_08_CSMS — Set Variable Monitoring - One SetMonitoringData element
 * OCPP 2.0.1 Edition 4 Part 6, printed page 852. Use case N04. Requirements N04.FR.01, .02, .17.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_N_08_CSMS',
  title: 'Set Variable Monitoring - One SetMonitoringData element',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const evse = { name: 'EVSE', evse: { id: t.cfg.evseId } }
    await t.csmsCall({
      step: '1-2',
      action: 'SetVariableMonitoring',
      // Manual action: "install monitors on EVSE #<Configured evseId>, AvailabilityState, Delta, severity 8".
      trigger: () =>
        t.csms.sendAction('SetVariableMonitoring', {
          setMonitoringData: [{ value: 1, type: 'Delta', severity: 8, component: evse, variable: { name: 'AvailabilityState' } }],
        }),
      validate: (request) => {
        t.equal(t.get(request, 'setMonitoringData[0].value'), 1, 'setMonitoringData[0].value')
        t.equal(t.get(request, 'setMonitoringData[0].type'), 'Delta', 'setMonitoringData[0].type')
        t.equal(t.get(request, 'setMonitoringData[0].severity'), 8, 'setMonitoringData[0].severity')
        t.equal(t.get(request, 'setMonitoringData[0].component.name'), 'EVSE', 'setMonitoringData[0].component.name')
        t.equal(t.get(request, 'setMonitoringData[0].component.evse.id'), t.cfg.evseId, 'setMonitoringData[0].component.evse.id')
        t.equal(t.get(request, 'setMonitoringData[0].variable.name'), 'AvailabilityState', 'setMonitoringData[0].variable.name')
      },
      // Step 2: setMonitoringResult[0].status = Accepted.
      respond: {
        setMonitoringResult: [{ id: 1, status: 'Accepted', type: 'Delta', severity: 8, component: evse, variable: { name: 'AvailabilityState' } }],
      },
    })
  },
})
