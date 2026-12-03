/**
 * TC_A_01_CSMS — Basic Authentication - Valid username/password combination
 * OCPP 2.0.1 Edition 4 Part 6, printed page 609. Use cases A00, B01. Requirements A00.FR.204, B01.FR.02.
 * Prerequisite: the CSMS supports security profile 1 and/or 2 (run with --sp 1 to exercise profile 1).
 * Configuration state: the CSMS has the station's BasicAuthPassword (set by the product's onboarding).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_A_01_CSMS',
  title: 'Basic Authentication - Valid username/password combination',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    await t.step('1-2', 'HTTP upgrade with Authorization: Basic <ChargingStationId:BasicAuthPassword>; CSMS validates and upgrades', async () => {
      const result = await t.station.connect()
      t.assert(result.ok, 'The CSMS must upgrade the connection when the Basic credentials are valid', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
    await t.step('3-4', 'BootNotificationRequest; BootNotificationResponse', async () => {
      const response = await t.station.boot('PowerUp')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('5-6', 'Test System notifies the current state of all connectors; CSMS responds accordingly', async () => {
      await t.station.notifyAllConnectors()
    })
  },
})
