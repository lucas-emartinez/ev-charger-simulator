/**
 * Shared helpers of the O block (display messages). The "<Configured ...>" values of the
 * official scripts are fixed here; the operator request carries exactly these values and the
 * tool validations compare the CSMS request against them (the value a manual action asked for).
 */
import type { TestContext } from '../../../src/dsl/context.ts'

type Json = Record<string, unknown>

export const CONFIGURED = {
  id: 1001,
  priority: 'NormalCycle',
  format: 'UTF8',
  state: 'Charging',
  content: 'Welcome to the test CSMS',
  language: 'en',
} as const

/** A MessageInfoType as it is sent in SetDisplayMessageRequest.message. */
export function messageInfo(overrides: Json = {}): Json {
  return {
    id: CONFIGURED.id,
    priority: CONFIGURED.priority,
    message: { format: CONFIGURED.format, language: CONFIGURED.language, content: CONFIGURED.content },
    ...overrides,
  }
}

/** Memory State "A display message is configured": the Test System already holds it. */
export function configureDisplayMessage(t: TestContext, overrides: Json = {}): Json {
  const message = messageInfo(overrides)
  t.station.model.displayMessages.set(message.id as number, message)
  return message
}

/** Manual action: request the CSMS to send a SetDisplayMessageRequest with `message`. */
export function requestSetDisplayMessage(t: TestContext, message: Json) {
  return () => t.csms.sendAction('SetDisplayMessage', { message })
}

export function requestGetDisplayMessages(t: TestContext, request: Json) {
  return () => t.csms.sendAction('GetDisplayMessages', request)
}

export function requestClearDisplayMessage(t: TestContext, id: number) {
  return () => t.csms.sendAction('ClearDisplayMessage', { id })
}

/** The message `id` of the SetDisplayMessageRequest. */
export function checkMessageId(t: TestContext, request: Json, expected: number): void {
  t.equal(t.get(request, 'message.id'), expected, 'SetDisplayMessageRequest.message.id')
}

/** Steps 3-4 of the GetDisplayMessages scripts: NotifyDisplayMessagesRequest / Response. */
export async function notifyDisplayMessages(t: TestContext, requestId: unknown, messages: Json[]): Promise<void> {
  await t.step('3-4', 'NotifyDisplayMessagesRequest; NotifyDisplayMessagesResponse', async () => {
    await t.station.send('NotifyDisplayMessages', { requestId, messageInfo: messages, tbc: false })
  })
}

/** An ISO timestamp `seconds` from now. */
export function inSeconds(seconds: number): string {
  return new Date(Date.now() + seconds * 1000).toISOString()
}
