/**
 * TC_A_03_CSMS — Basic Authentication - Invalid password
 * OCPP 2.0.1 Edition 4 Part 6, printed page 611. Use case A00. Requirement A00.FR.204.
 */
import { randomBytes } from 'node:crypto'
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_A_03_CSMS',
  title: 'Basic Authentication - Invalid password',
  profile: 'Core',
  versions: ['2.0.1'],
  async run(t) {
    await t.step('1-2', 'HTTP upgrade without an Authorization header; CSMS rejects the upgrade', async () => {
      const result = await t.station.connect({ password: null })
      if (result.ok) {
        t.fail('The CSMS must reject an upgrade request that carries no Authorization header', {
          expected: 'connection upgrade rejected',
          received: 'HTTP 101 Switching Protocols',
        })
      }
      t.note(`Step 2: upgrade rejected with ${result.httpStatus ? `HTTP ${result.httpStatus}` : result.error}`)
    })
    await t.step('3-4', 'HTTP upgrade with a random high-entropy password (identifierString, 16-40 chars); CSMS rejects the upgrade', async () => {
      // 20 random bytes as hex: 40 alphanumeric characters, a valid identifierString.
      const wrongPassword = randomBytes(20).toString('hex')
      const result = await t.station.connect({ password: wrongPassword })
      if (result.ok) {
        t.fail('The CSMS must reject the upgrade when the Basic auth password is wrong', {
          expected: 'connection upgrade rejected',
          received: 'HTTP 101 Switching Protocols',
        })
      }
      t.note(`Step 4: upgrade rejected with ${result.httpStatus ? `HTTP ${result.httpStatus}` : result.error}`)
    })
  },
})
