/**
 * TC_O_09_CSMS — Get a Specific Display Message - State
 * OCPP 2.0.1 Edition 4 Part 6, printed page 888. Use case O04.
 * Memory State: a message with <Configured_State> is configured (held by the Test System).
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { CONFIGURED, configureDisplayMessage, notifyDisplayMessages, requestGetDisplayMessages } from './_display.ts'

export default defineCase({
  id: 'TC_O_09_CSMS',
  title: 'Get a Specific Display Message - State',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const message = configureDisplayMessage(t, { state: CONFIGURED.state })
    const call = await t.csmsCall({
      step: '1-2',
      action: 'GetDisplayMessages',
      trigger: requestGetDisplayMessages(t, { requestId: 1, state: CONFIGURED.state }),
      validate: (request) => {
        t.equal(request.state, CONFIGURED.state, 'GetDisplayMessagesRequest.state')
        t.absent(request.priority, 'GetDisplayMessagesRequest.priority')
        t.absent(request.id, 'GetDisplayMessagesRequest.id')
        t.present(request.requestId, 'GetDisplayMessagesRequest.requestId')
      },
      respond: { status: 'Accepted' },
    })
    await notifyDisplayMessages(t, call.payload.requestId, [message])
  },
})
