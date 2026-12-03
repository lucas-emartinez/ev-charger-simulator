/**
 * Connectivity steps of the 1.6 offline scripts (section 3.12): "[Remove connectivity between
 * Charge Point and Central System.]" closes the WebSocket; "[Restore connectivity ...]" opens it
 * again (no BootNotification: the Charge Point did not reboot). What the EV driver does in between
 * happens on the Charge Point only; its transaction messages are queued and keep the times at
 * which the events happened (`offlineTime`).
 */
import type { TestContext16 } from '../../../src/dsl/context16.ts'

export async function removeConnectivity(t: TestContext16): Promise<void> {
  await t.station.disconnect()
  t.note('Connectivity removed: the Charge Point closed its WebSocket connection.')
}

export async function restoreConnectivity(t: TestContext16): Promise<void> {
  const result = await t.station.connect()
  t.assert(result.ok, 'The Central System must accept the reconnection of the Charge Point when connectivity is restored', {
    expected: 'HTTP 101',
    received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
  })
  t.note('Connectivity restored: the Charge Point reconnected (no reboot, so no BootNotification).')
}

/** Time of an event that happens while offline: now, then a short pause so the next event is later. */
export async function offlineTime(t: TestContext16): Promise<string> {
  const at = t.station.now()
  await t.sleep(t.cfg.transactionDurationMs)
  return at
}
