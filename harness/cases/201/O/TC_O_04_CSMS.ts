/**
 * TC_O_04_CSMS — Clear Display Message - Success
 * OCPP 2.0.1 Edition 4 Part 6, printed page 883. Use case O05.
 * Memory State: a display message is configured (held by the Test System).
 * Official Before is N/a; the station is Booted first so the CSMS can address it.
 * The note about a GetDisplayMessagesRequest "as a help method" is for CSMS implementations
 * that combine both features; it is not a numbered step and is not performed.
 */
import { defineCase } from '../../../src/dsl/define.ts'
import { configureDisplayMessage, requestClearDisplayMessage } from './_display.ts'

export default defineCase({
  id: 'TC_O_04_CSMS',
  title: 'Clear Display Message - Success',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    const message = configureDisplayMessage(t)
    await t.csmsCall({
      step: '1-2',
      action: 'ClearDisplayMessage',
      trigger: requestClearDisplayMessage(t, message.id as number),
      validate: (request) => {
        t.equal(request.id, message.id, 'ClearDisplayMessageRequest.id')
      },
      respond: { status: 'Accepted' },
    })
  },
})
