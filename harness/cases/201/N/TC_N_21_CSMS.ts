/**
 * TC_N_21_CSMS — Alert Event - HardWiredMonitor
 * OCPP 2.0.1 Edition 4 Part 6, printed page 857. Use case N07. Requirement N07.FR.03.
 * The official "Before" is N/a; the station is Booted so that it is connected to the CSMS.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyEventPayload } from './n-common.ts'

export default defineCase({
  id: 'TC_N_21_CSMS',
  title: 'Alert Event - HardWiredMonitor',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'NotifyEventRequest with eventNotificationType HardWiredMonitor; CSMS returns NotifyEventResponse', async () => {
      const response = await t.station.send('NotifyEvent', notifyEventPayload(t, { eventNotificationType: 'HardWiredMonitor', trigger: 'Alerting' }))
      t.equal(response, {}, 'NotifyEventResponse (empty body)')
    })
  },
})
