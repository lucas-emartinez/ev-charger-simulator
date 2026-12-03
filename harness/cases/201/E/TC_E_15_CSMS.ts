/**
 * TC_E_15_CSMS — Stop transaction options - StopAuthorized - Local
 * OCPP 2.0.1 Edition 4 Part 6, printed page 693. Use case E06(S3). Requirement E06.FR.03.
 * Before: State is EnergyTransferStarted (Booted -> Authorized -> cable plugged -> Charging).
 * Together with the reusable states this is a complete transaction: Started, Updated, Ended.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_E_15_CSMS',
  title: 'Stop transaction options - StopAuthorized - Local',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'EnergyTransferStarted',
  async run(t) {
    await t.step('1-2', 'TransactionEventRequest triggerReason StopAuthorized, stoppedReason Local, eventType Ended; TransactionEventResponse', async () => {
      await t.station.transactionEvent({ eventType: 'Ended', triggerReason: 'StopAuthorized', stoppedReason: 'Local' })
    })
  },
})
