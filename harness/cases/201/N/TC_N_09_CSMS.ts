/**
 * TC_N_09_CSMS — Set Variable Monitoring - Multiple elements on different component and variable
 * OCPP 2.0.1 Edition 4 Part 6, printed page 853. Use case N04. Requirements N04.FR.01, .02, .17.
 * The official "Before" is N/a; a CSMS can only address a connected station, so the station is Booted first.
 * The script names the second element setMonitoringDate[1] (typo); it is validated as setMonitoringData[1].
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_N_09_CSMS',
  title: 'Set Variable Monitoring - Multiple elements on different component and variable',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const evse = { name: 'EVSE', evse: { id: t.cfg.evseId } }
    const station = { name: 'ChargingStation' }
    await t.csmsCall({
      step: '1-2',
      action: 'SetVariableMonitoring',
      // Manual action: "install monitors on EVSE #<Configured evseId> and ChargingStation, AvailabilityState, Delta, severity 8".
      trigger: () =>
        t.csms.sendAction('SetVariableMonitoring', {
          setMonitoringData: [
            { value: 1, type: 'Delta', severity: 8, component: evse, variable: { name: 'AvailabilityState' } },
            { value: 1, type: 'Delta', severity: 8, component: station, variable: { name: 'AvailabilityState' } },
          ],
        }),
      validate: (request) => {
        t.equal(t.get(request, 'setMonitoringData[0].value'), 1, 'setMonitoringData[0].value')
        t.equal(t.get(request, 'setMonitoringData[0].type'), 'Delta', 'setMonitoringData[0].type')
        t.equal(t.get(request, 'setMonitoringData[0].severity'), 8, 'setMonitoringData[0].severity')
        t.equal(t.get(request, 'setMonitoringData[0].component.name'), 'EVSE', 'setMonitoringData[0].component.name')
        t.equal(t.get(request, 'setMonitoringData[0].component.evse.id'), t.cfg.evseId, 'setMonitoringData[0].component.evse.id')
        t.equal(t.get(request, 'setMonitoringData[0].variable.name'), 'AvailabilityState', 'setMonitoringData[0].variable.name')
        t.equal(t.get(request, 'setMonitoringData[1].value'), 1, 'setMonitoringData[1].value')
        t.equal(t.get(request, 'setMonitoringData[1].type'), 'Delta', 'setMonitoringData[1].type')
        t.equal(t.get(request, 'setMonitoringData[1].severity'), 8, 'setMonitoringData[1].severity')
        t.equal(t.get(request, 'setMonitoringData[1].component.name'), 'ChargingStation', 'setMonitoringData[1].component.name')
        t.equal(t.get(request, 'setMonitoringData[1].variable.name'), 'AvailabilityState', 'setMonitoringData[1].variable.name')
      },
      // Step 2: setMonitoringResult[0].status = Accepted (both elements are accepted).
      respond: {
        setMonitoringResult: [
          { id: 1, status: 'Accepted', type: 'Delta', severity: 8, component: evse, variable: { name: 'AvailabilityState' } },
          { id: 2, status: 'Accepted', type: 'Delta', severity: 8, component: station, variable: { name: 'AvailabilityState' } },
        ],
      },
    })
  },
})
