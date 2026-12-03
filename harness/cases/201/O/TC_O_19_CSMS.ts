/**
 * TC_O_19_CSMS — Set Display Message - NotSupportedMessageFormat
 * OCPP 2.0.1 Edition 4 Part 6, printed page 896. Use case O01.
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 * The Test System answers NotSupportedMessageFormat as the script dictates.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { checkMessageId, CONFIGURED, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_19_CSMS',
  title: 'Set Display Message - NotSupportedMessageFormat',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.csmsCall({
      step: '1-2',
      action: 'SetDisplayMessage',
      trigger: requestSetDisplayMessage(t, messageInfo({ message: { format: 'HTML', content: '<b>Welcome</b>' } })),
      validate: (request) => {
        checkMessageId(t, request, CONFIGURED.id)
      },
      respond: { status: 'NotSupportedMessageFormat' },
    })
  },
})
