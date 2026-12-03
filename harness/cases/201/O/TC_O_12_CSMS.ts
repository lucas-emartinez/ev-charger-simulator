/**
 * TC_O_12_CSMS — Set Display Message - Replace DisplayMessage
 * OCPP 2.0.1 Edition 4 Part 6, printed page 891. Use case O06.
 * Memory State: a display message is configured (held by the Test System). The operator sends
 * a message with the same id. (The script labels the tool validations "Step 2"; they belong to
 * the request, which is step 1.)
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { CONFIGURED, checkMessageId, configureDisplayMessage, messageInfo, requestSetDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_12_CSMS',
  title: 'Set Display Message - Replace DisplayMessage',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const configured = configureDisplayMessage(t)
    await t.csmsCall({
      step: '1-2',
      action: 'SetDisplayMessage',
      trigger: requestSetDisplayMessage(t, messageInfo({ id: configured.id, message: { format: CONFIGURED.format, content: 'Replacement text' } })),
      validate: (request) => {
        checkMessageId(t, request, configured.id as number)
        t.equal(t.get(request, 'message.priority'), CONFIGURED.priority, 'SetDisplayMessageRequest.message.priority')
      },
      respond: { status: 'Accepted' },
    })
  },
})
