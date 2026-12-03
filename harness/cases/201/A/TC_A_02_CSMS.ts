/**
 * TC_A_02_CSMS — Basic Authentication - Username does not equal ChargingStationId
 * OCPP 2.0.1 Edition 4 Part 6, printed page 610. Use case A00. Requirement A00.FR.204.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_A_02_CSMS',
  title: 'Basic Authentication - Username does not equal ChargingStationId',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    await t.step('1-2', 'HTTP upgrade with username "<ChargingStationId>Invalid" and the configured password; CSMS rejects the upgrade', async () => {
      const result = await t.station.connect({ username: `${t.station.id}Invalid` })
      if (result.ok) {
        t.fail('The CSMS must reject the upgrade when the Basic auth username differs from the ChargingStationId', {
          expected: 'connection upgrade rejected',
          received: 'HTTP 101 Switching Protocols',
        })
      }
      t.note(`Upgrade rejected with ${result.httpStatus ? `HTTP ${result.httpStatus}` : result.error}`)
    })
  },
})
