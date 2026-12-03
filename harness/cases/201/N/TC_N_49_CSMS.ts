/**
 * TC_N_49_CSMS — Alert Event - LowerThreshold/UpperThreshold cleared after reboot
 * OCPP 2.0.1 Edition 4 Part 6, printed page 876. Use case N07. Requirements N/a.
 * The official "Before" is N/a; the station is Booted so that it is connected to the CSMS.
 * Script: the Test System sends a NotifyEventRequest with eventData.cleared true; the CSMS responds with a NotifyEventResponse
 * (no tool validation).
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyEventPayload } from './n-common.ts'

export default defineCase({
  id: 'TC_N_49_CSMS',
  title: 'Alert Event - LowerThreshold/UpperThreshold cleared after reboot',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'NotifyEventRequest with eventData.cleared true; CSMS responds with NotifyEventResponse', async () => {
      await t.station.send('NotifyEvent', notifyEventPayload(t, { cleared: true, trigger: 'Alerting', eventNotificationType: 'CustomMonitor', component: { name: 'ChargingStation' }, variable: { name: 'Power' } }))
    })
  },
})
