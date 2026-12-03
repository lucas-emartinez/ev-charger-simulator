/**
 * TC_F_18_CSMS — Trigger message - FirmwareStatusNotification - Idle
 * OCPP 2.0.1 Edition 4 Part 6, printed page 721. Use case F06. Requirement(s): F06.FR.01.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_18_CSMS',
  title: 'Trigger message - FirmwareStatusNotification - Idle',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('FirmwareStatusNotification'),
      validate: (request) => {
        t.equal(request.requestedMessage, 'FirmwareStatusNotification', 'TriggerMessageRequest.requestedMessage')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'FirmwareStatusNotificationRequest; FirmwareStatusNotificationResponse', async () => {
      await t.station.send('FirmwareStatusNotification', { status: 'Idle' })
    })
  },
})
