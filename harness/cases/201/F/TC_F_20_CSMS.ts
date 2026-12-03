/**
 * TC_F_20_CSMS — Trigger message - Heartbeat
 * OCPP 2.0.1 Edition 4 Part 6, printed page 722. Use case F06. Requirement(s): F06.FR.01.
 * The official "Before" is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_F_20_CSMS',
  title: 'Trigger message - Heartbeat',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'TriggerMessage',
      trigger: () => t.csms.triggerMessage('Heartbeat'),
      validate: (request) => {
        t.equal(request.requestedMessage, 'Heartbeat', 'TriggerMessageRequest.requestedMessage')
      },
      respond: { status: 'Accepted' },
    })
    await t.step('3-4', 'HeartbeatRequest; HeartbeatResponse', async () => {
      await t.station.send('Heartbeat', {})
    })
  },
})
