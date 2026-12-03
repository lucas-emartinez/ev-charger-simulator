/**
 * TC_E_39_CSMS — Stop transaction options - Deauthorized - timeout
 * OCPP 2.0.1 Edition 4 Part 6, printed page 688. Use cases E03, E06.
 * Requirements E03.FR.04, E03.FR.05, E06.FR.04. Before: State is Authorized.
 * "Executed after the <Configured EV connection timeout> expires": shortened to the configured
 * transaction duration (1 s).
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_39_CSMS',
  title: 'Stop transaction options - Deauthorized - timeout',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Authorized',
  async run(t) {
    await t.sleep(t.cfg.transactionDurationMs)
    await t.step('1-2', 'TransactionEventRequest Ended / EVConnectTimeout / stoppedReason Timeout; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'EVConnectTimeout', stoppedReason: 'Timeout' })
    })
  },
})
