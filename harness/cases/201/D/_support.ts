/** Helpers for the Local Authorization List cases (block D). */
import type { TestContext } from '../../../src/dsl/context.ts'

type Json = Record<string, unknown>

/**
 * The CSMS pushes its Full list right after every boot. Cases that start from Booted and then
 * send their own list must wait until that list has been applied, otherwise the station's list
 * version (what "bigger than currently configured" refers to) is a race. Registered before
 * booting, so nothing is missed; a missing list is only noted, it is not what the case verifies.
 */
export async function bootAndSettleLocalList(t: TestContext): Promise<void> {
  const pending = t.station.expectCall('SendLocalList', { step: 'boot', match: (request) => request.updateType === 'Full', timeoutMs: 4000 })
  pending.catch(() => undefined)
  await t.state.booted()
  try {
    await pending
  } catch {
    t.note('The CSMS did not push its Full Local Authorization List after boot within 4 s (not part of this script)')
  }
}

export function localListEntries(request: Json): Array<Record<string, unknown>> {
  return (request.localAuthorizationList as Array<Record<string, unknown>> | undefined) ?? []
}

/**
 * Operator call that sends a Differential list. The product answers 409 CONFLICT ("the list needs a
 * full synchronization") while it has not yet recorded the outcome of its own post-boot Full list,
 * which is a race between the station's response and the CSMS bookkeeping, not part of the script.
 * The call is repeated for up to 10 s on that exact 409; any other answer is returned as is.
 */
export async function differentialWhenSynced(t: TestContext, path: string, body: Json) {
  const deadline = Date.now() + 10_000
  for (;;) {
    const response = await t.csms.rest('POST', `/api/v1/local-auth/${t.csms.station.chargerId}/${path}`, body)
    if (response.status !== 409 || Date.now() > deadline) return response
    await t.sleep(250)
  }
}
