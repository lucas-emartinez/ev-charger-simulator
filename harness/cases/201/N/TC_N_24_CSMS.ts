/**
 * TC_N_24_CSMS — Set Variable Monitoring - Periodic event
 * OCPP 2.0.1 Edition 4 Part 6, printed page 858. Use case N08. Requirement N08.FR.02.
 * The official "Before" is N/a; the station is Booted so that it is connected to the CSMS.
 * "Step 1 and 2 will be repeated n times": n is not specified; the case repeats them 3 times.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { notifyEventPayload } from './n-common.ts'

export default defineCase({
  id: 'TC_N_24_CSMS',
  title: 'Set Variable Monitoring - Periodic event',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    for (let repetition = 1; repetition <= 3; repetition++) {
      await t.step('1-2', `NotifyEventRequest (periodic, repetition ${repetition}); CSMS returns NotifyEventResponse`, async () => {
        const response = await t.station.send(
          'NotifyEvent',
          notifyEventPayload(t, {
            trigger: 'Periodic',
            eventNotificationType: 'PreconfiguredMonitor',
            component: { name: 'EVSE', evse: { id: t.cfg.evseId } },
            variable: { name: 'Power' },
            actualValue: String(repetition * 1000),
          }),
        )
        t.equal(response, {}, 'NotifyEventResponse (empty body)')
      })
    }
  },
})
