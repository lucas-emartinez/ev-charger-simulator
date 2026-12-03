/**
 * TC_F_15_CSMS — Trigger message - LogStatusNotification - Idle
 * OCPP 2.0.1 Edition 4 Part 6, printed page 720. Use case F06. Requirement(s): F06.FR.01.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_15_CSMS',
  title: 'Trigger message - LogStatusNotification - Idle',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('LogStatusNotification'),
      validate: (request) => {
        t.equal(request.requestedMessage, 'LogStatusNotification', 'TriggerMessageRequest.requestedMessage')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'LogStatusNotificationRequest; LogStatusNotificationResponse', async () => {
      await t.station.send('LogStatusNotification', { status: 'Idle' })
    })
  },
})
