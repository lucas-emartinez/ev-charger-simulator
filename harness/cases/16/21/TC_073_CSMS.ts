/**
 * TC_073_CSMS — Update Charge Point Password for HTTP Basic Authentication
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.1, Table 179, printed pages 155-156.
 * Feature profile: Security. Prerequisite: the Central System supports security profile 1 and/or 2
 * (this run: the run's profile, 2 by default). Before: n/a (started from Booted, general
 * pre-conditions of 1.3).
 *
 * Manual action "Update the basic authentication password": the operator's
 * set_basic_auth_password command without a password, so the Central System generates it (the
 * script advises a random binary password). Step 1 validations: key AuthorizationKey; the value is
 * the hex representation of the password, at most 40 hex characters, 16 to 20 bytes. Step 3: the
 * Charge Point disconnects and reconnects presenting the new password (its raw bytes).
 */
import { defineCase16 } from '../../../src/dsl/define16.ts'

export default defineCase16({
  id: 'TC_073_CSMS',
  title: 'Update Charge Point Password for HTTP Basic Authentication',
  profile: 'Security',
  versions: ['1.6'],
  before: 'Booted',
  async run(t) {
    const call = await t.csmsCall({
      step: '1-2',
      action: 'ChangeConfiguration',
      match: (request) => request.key === 'AuthorizationKey',
      trigger: () => t.csms.setBasicAuthPassword(),
      validate: (request) => {
        t.equal(request.key, 'AuthorizationKey', 'ChangeConfiguration.req key')
        const value = String(request.value ?? '')
        t.assert(/^[0-9A-Fa-f]*$/.test(value) && value.length % 2 === 0, 'ChangeConfiguration.req value contains the hex encoded representation of the basic authentication password', { expected: 'hexadecimal string', received: `${value.length} characters` })
        t.assert(value.length <= 40, 'The hexadecimal representation of the password has a maximum of 40 characters', { expected: '<= 40', received: value.length })
        const bytes = value.length / 2
        t.assert(bytes >= 16 && bytes <= 20, 'The length of the password must be between 16 and 20 bytes', { expected: '16..20 bytes', received: `${bytes} bytes` })
      },
      respond: { status: 'Accepted' },
    })
    const newKey = String(call.payload.value)
    await t.step(3, 'The Charge Point disconnects its current connection and reconnects to the Central System using the password from step 1', async () => {
      await t.station.disconnect()
      t.station.connection.password = newKey
      const result = await t.station.connect()
      t.assert(result.ok, 'The Central System must accept the reconnection with the new password', {
        expected: 'HTTP 101 Switching Protocols',
        received: result.httpStatus ? `HTTP ${result.httpStatus}` : result.error,
      })
    })
  },
})
