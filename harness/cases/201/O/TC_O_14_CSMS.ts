/**
 * TC_O_14_CSMS — Set Display Message - Remove message after EndTime
 * OCPP 2.0.1 Edition 4 Part 6, printed page 893. Use case O01. Requirement O01_FR_05.
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkMessageId, CONFIGURED, inSeconds, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_14_CSMS',
  title: 'Set Display Message - Remove message after EndTime',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const endDateTime = inSeconds(3600)
    await t.csmsCall({
      step: '1-2',
      action: 'SetDisplayMessage',
      trigger: requestSetDisplayMessage(t, messageInfo({ endDateTime })),
      validate: (request) => {
        checkMessageId(t, request, CONFIGURED.id)
        t.equal(t.get(request, 'message.endDateTime'), endDateTime, 'SetDisplayMessageRequest.message.endDateTime')
      },
      respond: { status: 'Accepted' },
    })
  },
})
