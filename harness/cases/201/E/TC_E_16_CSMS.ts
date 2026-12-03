/**
 * TC_E_16_CSMS — Stop transaction options - Deauthorized - Invalid idToken
 * OCPP 2.0.1 Edition 4 Part 6, printed page 701. Use case E06(S3).
 * The official "Before" is N/a; the station is Booted first so the CSMS accepts its messages.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_16_CSMS',
  title: 'Stop transaction options - Deauthorized - Invalid idToken',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest Started / Authorized with the configured invalid idToken; TransactionEventResponse', async () => {
      const response = await t.station.transactionEvent({
        eventType: 'Started',
        triggerReason: 'Authorized',
        idToken: t.cfg.invalidIdToken,
      })
      t.oneOf(t.get(response, 'idTokenInfo.status'), ['Invalid', 'Unknown'], 'TransactionEventResponse.idTokenInfo.status')
    })
    await t.step('3-4', 'TransactionEventRequest Ended / Deauthorized / stoppedReason DeAuthorized; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'Deauthorized', stoppedReason: 'DeAuthorized' })
    })
  },
})
