/**
 * TC_O_11_CSMS — Get a Specific Display Message - Unknown parameters
 * OCPP 2.0.1 Edition 4 Part 6, printed page 890. Use case O04.
 * Memory State: a display message is configured (held by the Test System). The operator asks
 * for a different id; the Test System answers Unknown as the script dictates.
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configureDisplayMessage, requestGetDisplayMessages } from './_display.ts'

export default defineCase({
  id: 'TC_O_11_CSMS',
  title: 'Get a Specific Display Message - Unknown parameters',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const message = configureDisplayMessage(t)
    const differentId = (message.id as number) + 1
    await t.csmsCall({
      step: '1-2',
      action: 'GetDisplayMessages',
      trigger: requestGetDisplayMessages(t, { requestId: 1, id: [differentId] }),
      validate: (request) => {
        t.equal(request.id, [differentId], 'GetDisplayMessagesRequest.id (a different generated id)')
        t.present(request.requestId, 'GetDisplayMessagesRequest.requestId')
      },
      respond: { status: 'Unknown' },
    })
  },
})
