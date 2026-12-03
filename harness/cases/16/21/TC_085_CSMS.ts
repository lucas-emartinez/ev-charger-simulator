/**
 * TC_085_CSMS — Basic Authentication - Valid username/password combination
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.1, Table 190, printed pages 167-168.
 * Feature profile: Security. Prerequisite: the Central System supports security profile 1 and/or 2
 * (this run uses the run's profile, 2 by default; run with --sp 1 for profile 1).
 * Before: "The OCTT closes the connection": the case starts disconnected.
 *
 * The BasicAuthPassword is the 40-hex AuthorizationKey the product issued at onboarding (Tool
 * validations note, option 1: 32-40 characters are the hex form); the Charge Point presents its
 * 20 raw bytes in the Authorization header.
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_085_CSMS',
  title: 'Basic Authentication - Valid username/password combination',
  profile: 'Security',
  versions: ['1.6'],
  async run(t) {
    await t.step('1-2', 'HTTP upgrade request with Basic <ChargePointId:AuthorizationKey>; the Central System upgrades the connection to a WebSocket connection', async () => {
      const result = await t.station.connect()
      t.assert(result.ok, 'The Central System must upgrade the connection when the Basic credentials are valid', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
    await t.step('3-4', 'BootNotification.req; BootNotification.conf', () => t.station.boot())
    await t.step('5-6', 'StatusNotification.req per connector and connectorId=0; StatusNotification.conf', () => t.station.notifyAllConnectors())
  },
})
