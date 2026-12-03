/**
 * Steps shared by TC_013_CSMS (Hard) and TC_014_CSMS (Soft): the two scripts are identical except
 * for the reset type.
 */
import type { TestContext16 } from '../../../src/dsl/context16.ts'

export async function resetAndReboot(t: TestContext16, type: 'Hard' | 'Soft'): Promise<void> {
  await t.csmsCall({
    step: '1-2',
    action: 'Reset',
    trigger: () => t.csms.reset(type),
    validate: (request) => t.equal(request.type, type, 'Reset.req type'),
    respond: { status: 'Accepted' },
  })
  await t.step('3-4', 'BootNotification.req after the reboot; BootNotification.conf', async () => {
    await t.station.disconnect()
    const reconnect = await t.station.connect()
    t.assert(reconnect.ok, 'The Central System must accept the reconnection of the Charge Point after the reset', {
      expected: 'HTTP 101',
      received: reconnect.httpStatus ? `HTTP ${reconnect.httpStatus}` : reconnect.error,
    })
    const response = await t.station.boot()
    t.equal(response.status, 'Accepted', 'BootNotification.conf status')
  })
  await t.step('5-6', 'StatusNotification.req Available per connector and connectorId=0; StatusNotification.conf', async () => {
    for (const id of [0, ...t.station.model.connectors.map((connector) => connector.id)]) await t.station.statusNotification(id, 'Available')
  })
}
