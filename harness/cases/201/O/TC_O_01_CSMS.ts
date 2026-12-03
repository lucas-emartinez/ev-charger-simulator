/**
 * TC_O_01_CSMS — Set Display Message - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 880. Use case O01. Requirement O01_FR_04.
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { CONFIGURED, checkMessageId, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_01_CSMS',
  title: 'Set Display Message - Success',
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
        t.equal(t.get(request, 'message.priority'), CONFIGURED.priority, 'SetDisplayMessageRequest.message.priority')
        t.equal(t.get(request, 'message.message.format'), CONFIGURED.format, 'SetDisplayMessageRequest.message.message.format')
        t.equal(t.get(request, 'message.state'), CONFIGURED.state, 'SetDisplayMessageRequest.message.state')
      },
      respond: { status: 'Accepted' },
    })
  },
})
