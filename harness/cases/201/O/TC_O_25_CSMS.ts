/**
 * TC_O_25_CSMS — Set Display Message - Send Specific state
 * OCPP 2.0.1 Edition 4 Part 6, printed page 897. Use case O01.
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkMessageId, CONFIGURED, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_25_CSMS',
  title: 'Set Display Message - Send Specific state',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'SetDisplayMessage',
      trigger: requestSetDisplayMessage(t, messageInfo({ state: CONFIGURED.state })),
      validate: (request) => {
        checkMessageId(t, request, CONFIGURED.id)
        t.equal(t.get(request, 'message.state'), CONFIGURED.state, 'SetDisplayMessageRequest.message.state')
      },
      respond: { status: 'Accepted' },
    })
  },
})
