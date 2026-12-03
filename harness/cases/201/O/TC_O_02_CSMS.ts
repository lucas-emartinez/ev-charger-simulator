/**
 * TC_O_02_CSMS — Get all Display Messages - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 881. Use case O03.
 * Memory State: a display message is configured (held by the Test System).
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configureDisplayMessage, notifyDisplayMessages, requestGetDisplayMessages } from './_display.ts'

export default defineCase({
  id: 'TC_O_02_CSMS',
  title: 'Get all Display Messages - Success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const message = configureDisplayMessage(t)
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetDisplayMessages',
      trigger: requestGetDisplayMessages(t, { requestId: 1 }),
      validate: (request) => {
        t.present(request.requestId, 'GetDisplayMessagesRequest.requestId')
        t.absent(request.id, 'GetDisplayMessagesRequest.id')
        t.absent(request.priority, 'GetDisplayMessagesRequest.priority')
        t.absent(request.state, 'GetDisplayMessagesRequest.state')
      },
      respond: { status: 'Accepted' },
    })
    await notifyDisplayMessages(t, call.payload.requestId, [message])
  },
})
