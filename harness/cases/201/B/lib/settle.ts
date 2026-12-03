/**
 * After every boot the CSMS sends GetBaseReport, GetVariables and SendLocalList on its own.
 * Cases whose step 1 is an operator-requested GetBaseReport wait (bounded) until the CSMS's own
 * report request has arrived, so the step cannot be satisfied by that spontaneous request.
 * This is a synchronisation point, not an assertion.
 */
import type { TestContext } from '../../../../src/dsl/context.ts'

export async function settleBootTraffic(t: TestContext, maxMs = 5000): Promise<void> {
  const deadline = Date.now() + maxMs
  while (Date.now() < deadline) {
    if (t.station.unsolicited.some((call) => call.action === 'GetBaseReport')) {
      await t.sleep(300)
      return
    }
    await t.sleep(100)
  }
  t.note('The CSMS did not send its own GetBaseReport after the boot within the settle window')
}
