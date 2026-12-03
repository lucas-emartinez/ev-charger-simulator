/**
 * TC_G_20_CSMS — Connector status Notification - Lock Failure
 * OCPP 2.0.1 Edition 4 Part 6, printed page 736. Use case G05. Requirement(s): G05.FR.03.
 * The official "Before" is N/a; the station is Booted first so the CSMS can answer a connected station.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_G_20_CSMS',
  title: 'Connector status Notification - Lock Failure',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'NotifyEventRequest Delta ConnectorPlugRetentionLock Problem = true; NotifyEventResponse', async () => {
      await t.station.send('NotifyEvent', {
        generatedAt: t.station.now(),
        seqNo: 0,
        eventData: [
          {
            eventId: 1,
            timestamp: t.station.now(),
            trigger: 'Delta',
            actualValue: 'true',
            eventNotificationType: 'HardWiredNotification',
            component: { name: 'ConnectorPlugRetentionLock' },
            variable: { name: 'Problem' },
          },
        ],
      })
    })
  },
})
