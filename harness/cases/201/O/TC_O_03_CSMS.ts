/**
 * TC_O_03_CSMS — Get all Display Messages - No DisplayMessages configured
 * OCPP 2.0.1 Edition 4 Part 6, printed page 882. Use case O03.
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { requestGetDisplayMessages } from './_display.ts'

export default defineCase({
  id: 'TC_O_03_CSMS',
  title: 'Get all Display Messages - No DisplayMessages configured',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'GetDisplayMessages',
      trigger: requestGetDisplayMessages(t, { requestId: 1 }),
      validate: (request) => {
        t.present(request.requestId, 'GetDisplayMessagesRequest.requestId')
      },
      respond: { status: 'Unknown' },
    })
  },
})
