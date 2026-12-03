/**
 * TC_O_08_CSMS — Get a Specific Display Message - Priority
 * OCPP 2.0.1 Edition 4 Part 6, printed page 887. Use case O04.
 * Memory State: a message with <Configured_Priority> is configured (held by the Test System).
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { CONFIGURED, configureDisplayMessage, notifyDisplayMessages, requestGetDisplayMessages } from './_display.ts'

export default defineCase({
  id: 'TC_O_08_CSMS',
  title: 'Get a Specific Display Message - Priority',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const message = configureDisplayMessage(t)
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetDisplayMessages',
      trigger: requestGetDisplayMessages(t, { requestId: 1, priority: CONFIGURED.priority }),
      validate: (request) => {
        t.equal(request.priority, CONFIGURED.priority, 'GetDisplayMessagesRequest.priority')
        t.absent(request.id, 'GetDisplayMessagesRequest.id')
        t.absent(request.state, 'GetDisplayMessagesRequest.state')
        t.present(request.requestId, 'GetDisplayMessagesRequest.requestId')
      },
      respond: { status: 'Accepted' },
    })
    await notifyDisplayMessages(t, call.payload.requestId, [message])
  },
})
