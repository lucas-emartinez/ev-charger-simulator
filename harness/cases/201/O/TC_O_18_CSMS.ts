/**
 * TC_O_18_CSMS — Set Display Message - NotSupportedState
 * OCPP 2.0.1 Edition 4 Part 6, printed page 895. Use case O01.
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 * The Test System answers NotSupportedState as the script dictates.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkMessageId, CONFIGURED, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_18_CSMS',
  title: 'Set Display Message - NotSupportedState',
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
      respond: { status: 'NotSupportedState' },
    })
  },
})
