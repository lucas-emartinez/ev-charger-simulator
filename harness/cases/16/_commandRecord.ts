/**
 * Shared by 1.6 scripts whose expected result is that the Central System processes the Charge
 * Point's (not Accepted) answer to a command it sent. Not a case.
 *
 * "The Central System accepts the Reservation message with the not Accepted status" / "processes
 * the response" is checked on the CSMS's own record of the command (GET /ocpp/{id}/commands/{msg}):
 * it must have reached a final state with no error and hold the status the Charge Point answered.
 * A record that is missing, still sent/queued/pending, or holds another status is a FAIL.
 */
import type { TestContext16 } from '../../src/dsl/context16.ts'

type CsmsCallResult = Awaited<ReturnType<TestContext16['csmsCall']>>

export async function expectProcessed(t: TestContext16, call: CsmsCallResult, action: string, status: string, expected: string): Promise<void> {
  const messageId = call.command?.messageId
  if (!messageId) {
    await t.manualValidation(`${expected} (the operator command returned no message id to look up)`)
    return
  }
  await t.manualValidation(`${expected}: the CSMS record of the ${action} command holds the ${status} answer`, async () => {
    const attempt = await t.csms.waitCommandAttempt(messageId)
    t.note(`CSMS record of the ${action} command ${messageId}: ${JSON.stringify(attempt ?? null)}`)
    t.assert(attempt !== undefined, `The Central System keeps a record of the ${action} command it sent`, { expected: 'command record', received: 'none' })
    t.assert(!['sent', 'queued', 'pending'].includes(String(attempt?.status)), `The Central System processed the Charge Point's ${action} response (command record in a final state)`, {
      expected: 'a final status',
      received: attempt?.status,
    })
    t.equal(attempt?.error_code ?? null, null, `CSMS record of the ${action} command: error_code`)
    t.equal(t.get(attempt?.response_payload, 'status'), status, `CSMS record of the ${action} command: response status (the Charge Point's answer)`)
  })
}
